from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ragson_sdk.answering.schemas import AnswerApproach
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, ModelUsage
from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CalibrationReport,
    EvaluationCase,
    JudgePrompt,
    ScorecardMetric,
    ScoringSwitches,
    StrategyScorecard,
)
from ragson_sdk.query_enrichment.schemas import QueryEnrichmentConfig
from ragson_sdk.strategies.schemas import (
    AuditStage,
    ProviderProvenance,
    RAGResult,
    StrategyName,
    StrategyParameterSet,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.evaluation.custom_scoring import NO_CUSTOM_SCORING, CustomScoring
from ragson_server.application.evaluators.schemas import (
    REPEATED_EVALUATOR_MESSAGE,
    EvaluatorChoice,
    StoredEvaluator,
    has_repeated_evaluators,
)
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.infrastructure.schemas import StoreProvenance
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.prompts.schemas import AnswerApproachChoice
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.application.strategies.factory import StrategyFactory
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.config import MAXIMUM_CONCURRENT_RUNS, MAXIMUM_PROVIDER_ATTEMPTS
from ragson_server.infrastructure.app_database.schemas import (
    TESTSET_ID_KEYS,
    TESTSET_NAME_KEYS,
    ExperimentSummary,
)

EXPERIMENT_NAME_MAXIMUM_LENGTH = 120
CONTENDER_ID_MAXIMUM_LENGTH = 64
CONTENDER_ID_PATTERN = r"^[A-Za-z0-9_-]+$"
CONTENDER_NAME_MAXIMUM_LENGTH = 120
MAXIMUM_CONTENDERS = 12
MAXIMUM_EVALUATORS = 8


class JobStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class RunStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    DONE = "done"
    FAILED = "failed"
    CANCELLED = "cancelled"


class StrategyRun(BaseModel):
    contender_id: str
    strategy: StrategyName
    index_id: str
    status: RunStatus = RunStatus.PENDING
    result: RAGResult | None = None
    error: str | None = None
    evaluation: AnswerEvaluation | None = None
    evaluation_error: str | None = None
    # What a failed run spent before it failed; a finished run reports its usage in its result.
    usage: ModelUsage | None = None


class ContenderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contender_id: str = Field(
        min_length=1, max_length=CONTENDER_ID_MAXIMUM_LENGTH, pattern=CONTENDER_ID_PATTERN
    )
    name: str | None = Field(default=None, max_length=CONTENDER_NAME_MAXIMUM_LENGTH)
    strategy: StrategyName
    index_id: str = Field(default=DEFAULT_INDEX_ID, min_length=1)
    parameters: StrategyParameterSet = StrategyParameterSet()
    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
    providers: ProviderSelections = ProviderSelections()
    vector_store_connection_id: str | None = Field(default=None, min_length=1)
    answer_approach: AnswerApproachChoice | None = None

    @model_validator(mode="after")
    def correctness_judge_is_shared(self) -> Self:
        # The decision role is the correctness judge, so every contender is judged by one model.
        if self.providers.decision is not None:
            raise ValueError(
                "decision is the correctness judge: it is chosen once for the whole "
                "experiment in providers, never per contender"
            )
        return self


class ExperimentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=EXPERIMENT_NAME_MAXIMUM_LENGTH)
    testset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    contenders: list[ContenderRequest] = Field(min_length=1, max_length=MAXIMUM_CONTENDERS)
    providers: ProviderSelections = Field(default_factory=ProviderSelections)
    baseline_contender_id: str | None = None
    case_ids: list[str] | None = Field(default=None, min_length=1)
    max_concurrent_runs: int | None = Field(default=None, ge=1, le=MAXIMUM_CONCURRENT_RUNS)
    provider_max_attempts: int | None = Field(default=None, ge=1, le=MAXIMUM_PROVIDER_ATTEMPTS)
    evaluators: list[EvaluatorChoice] = Field(
        default_factory=list[EvaluatorChoice], max_length=MAXIMUM_EVALUATORS
    )
    scoring: ScoringSwitches = ScoringSwitches()

    @model_validator(mode="after")
    def evaluators_are_unique(self) -> Self:
        if has_repeated_evaluators(self.evaluators):
            raise ValueError(REPEATED_EVALUATOR_MESSAGE)
        return self

    @model_validator(mode="after")
    def contender_ids_are_unique(self) -> Self:
        contender_ids = [contender.contender_id for contender in self.contenders]
        if len(contender_ids) != len(set(contender_ids)):
            raise ValueError("contender_id values must be unique")
        return self

    @model_validator(mode="after")
    def case_ids_are_unique(self) -> Self:
        if self.case_ids is not None and len(self.case_ids) != len(set(self.case_ids)):
            raise ValueError("case_ids values must be unique")
        return self

    @model_validator(mode="after")
    def baseline_is_a_contender(self) -> Self:
        contender_ids = {contender.contender_id for contender in self.contenders}
        is_baseline_outside_comparison = (
            self.baseline_contender_id is not None
            and self.baseline_contender_id not in contender_ids
        )
        if is_baseline_outside_comparison:
            raise ValueError("baseline_contender_id must name one of the contenders")
        return self

    @property
    def effective_baseline_contender_id(self) -> str:
        return self.baseline_contender_id or self.contenders[0].contender_id


class Contender(BaseModel):
    contender_id: str
    name: str | None = None
    strategy: StrategyName
    index_id: str
    parameters: StrategyParameterSet
    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
    provider_selections: ProviderSelections
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    prompt_versions: dict[str, str] = Field(default_factory=dict)
    # None in experiments saved before an index could live in any vector store.
    vector_store_connection_id: str | None = None
    vector_store: StoreProvenance | None = None
    # None in experiments saved before temperatures were recorded.
    temperatures: dict[str, float | None] | None = None
    # The approach the contender ran with, copied in full; None in experiments saved before.
    answer_approach: AnswerApproach | None = None


class EvaluationCaseResult(BaseModel):
    case: EvaluationCase
    category: str | None = None
    runs: list[StrategyRun]


class JudgeProvenance(BaseModel):
    model: str
    prompt_version: str
    judged_answer_count: int
    cost_usd: float | None
    evaluator_cost_usd: float | None = None


class Experiment(BaseModel):
    experiment_id: str
    name: str = Field(min_length=1)
    testset_id: str = Field(validation_alias=TESTSET_ID_KEYS)
    testset_name: str = Field(validation_alias=TESTSET_NAME_KEYS)
    knowledge_base_id: str
    contenders: list[Contender]
    provider_selections: ProviderSelections
    execution_tuning: ExecutionTuning
    baseline_contender_id: str
    correctness_judge_configured: bool
    cases: list[EvaluationCaseResult]
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    stores_used: list[StoreProvenance] = Field(default_factory=list)
    status: JobStatus = JobStatus.PENDING
    scorecards: list[StrategyScorecard] = Field(default_factory=list)
    calibration: CalibrationReport | None = None
    judge: JudgeProvenance | None = None
    evaluators: list[StoredEvaluator] = Field(default_factory=list[StoredEvaluator])
    # Experiments saved before the switches scored everything.
    scoring: ScoringSwitches = ScoringSwitches()
    # A copy of the edited criteria the judge asked; empty means it asked the defaults.
    judge_prompts: list[JudgePrompt] = Field(default_factory=list[JudgePrompt])
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    started_at: datetime | None = None
    finished_at: datetime | None = None
    rescored_at: datetime | None = None
    rescore_error: str | None = None
    # Why the experiment stopped by itself, such as a plan limit; None after a cancel by the user.
    stopped_reason: str | None = None
    # Why a run that finished still failed as a whole, such as a result that could not be saved.
    error: str | None = None


class RunAudit(BaseModel):
    experiment_id: str
    case_id: str
    question: str
    expected_answer: str
    contender_id: str
    contender_name: str
    strategy: StrategyName
    status: RunStatus
    error: str | None
    answer: str | None
    correctness: float | None
    stages: tuple[AuditStage, ...]


class ScorecardDifference(BaseModel):
    contender_id: str
    baseline_contender_id: str
    strategy: StrategyName
    index_id: str
    metric_deltas: dict[ScorecardMetric, float]
    # True when no baseline contender ran the same settings, so the closest one stands in.
    configuration_changed: bool
    # True when a plan paid for the answers of one side, so its cost is the API price of its tokens.
    cost_is_estimated: bool = False


class ExperimentComparison(BaseModel):
    baseline: ExperimentSummary
    comparison: ExperimentSummary
    scorecard_differences: list[ScorecardDifference]
    judge_changed: bool = False


@dataclass(frozen=True)
class BatchExecution:
    strategy_factory: StrategyFactory
    components: StrategyComponents
    evaluator: AnswerEvaluator
    tracing: TracingRuntime
    correctness_judge_configured: bool
    execution_tuning: ExecutionTuning
    vector_store: StoreProvenance | None = None
    custom_evaluator: CustomEvaluator | None = None


ApproachResolver = Callable[[AnswerApproachChoice | None], Awaitable[AnswerApproach]]
EvaluatorResolver = Callable[[Sequence[EvaluatorChoice]], Awaitable[tuple[StoredEvaluator, ...]]]

# The vector store connection id is None for the active vector store.
ExecutionForSelections = Callable[[ProviderSelections, str | None], Awaitable[BatchExecution]]


@dataclass(frozen=True)
class ContenderExecution:
    contender: Contender
    components: StrategyComponents


@dataclass(frozen=True)
class ExperimentExecution:
    strategy_factory: StrategyFactory
    evaluator: AnswerEvaluator
    tracing: TracingRuntime
    correctness_judge_configured: bool
    execution_tuning: ExecutionTuning
    provider_selections: ProviderSelections
    contenders: tuple[ContenderExecution, ...]
    connection_gates: ConnectionGates
    stores_used: tuple[StoreProvenance, ...] = ()
    custom_scoring: CustomScoring = NO_CUSTOM_SCORING
    scoring: ScoringSwitches = field(default_factory=ScoringSwitches)
    judge_prompts: tuple[JudgePrompt, ...] = ()
    # The connections that score an answer again. A first run holds the ones of its contender.
    scoring_connection_ids: tuple[str, ...] = ()
