from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from rag_sdk.chunks.schemas import ConceptFilter
from rag_sdk.core.schemas import DEFAULT_INDEX_ID
from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CalibrationReport,
    EvaluationCase,
    ScorecardMetric,
    StrategyScorecard,
)
from rag_sdk.strategies.schemas import (
    ProviderProvenance,
    RAGResult,
    StrategyName,
    StrategyParameterSet,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.execution.tuning import ExecutionTuning
from rag_server.application.providers.role_schemas import ProviderSelections
from rag_server.application.strategies.factory import StrategyFactory
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.schemas import ExperimentSummary

EXPERIMENT_NAME_MAXIMUM_LENGTH = 120


class JobStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class RunStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    DONE = "done"
    FAILED = "failed"


class StrategyRun(BaseModel):
    strategy: StrategyName
    index_id: str
    status: RunStatus = RunStatus.PENDING
    result: RAGResult | None = None
    error: str | None = None
    evaluation: AnswerEvaluation | None = None
    evaluation_error: str | None = None


class BatchJob(BaseModel):
    job_id: str
    query: str
    knowledge_base_ids: list[str]
    strategies: list[StrategyName]
    index_ids: list[str]
    runs: list[StrategyRun]
    status: JobStatus = JobStatus.PENDING
    embedding_warm_up_ms: float | None = None
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    started_at: datetime | None = None
    finished_at: datetime | None = None


class BatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1)
    knowledge_base_ids: list[str] = Field(min_length=1)
    strategies: list[StrategyName] = Field(min_length=1)
    index_ids: list[str] = Field(default=[DEFAULT_INDEX_ID], min_length=1)
    providers: ProviderSelections = Field(default_factory=ProviderSelections)
    parameters: StrategyParameterSet = Field(default_factory=StrategyParameterSet)
    concept_filter: ConceptFilter | None = None


class BatchSubmission(BaseModel):
    job_id: str
    status: JobStatus
    total: int
    status_url: str


class BatchJobSnapshot(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    job_id: str
    status: JobStatus
    strategies: list[StrategyName]
    index_ids: list[str]
    runs: list[StrategyRun]
    embedding_warm_up_ms: float | None = None
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None


class ExperimentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=EXPERIMENT_NAME_MAXIMUM_LENGTH)
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    strategies: list[StrategyName] = Field(min_length=1)
    index_ids: list[str] = Field(default=[DEFAULT_INDEX_ID], min_length=1)
    providers: ProviderSelections = Field(default_factory=ProviderSelections)
    parameters: StrategyParameterSet = Field(default_factory=StrategyParameterSet)
    baseline_strategy: StrategyName | None = None
    case_ids: list[str] | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def baseline_is_compared(self) -> Self:
        is_baseline_outside_comparison = (
            self.baseline_strategy is not None and self.baseline_strategy not in self.strategies
        )
        if is_baseline_outside_comparison:
            raise ValueError("baseline_strategy must be one of strategies")
        return self


class EvaluationCaseResult(BaseModel):
    case: EvaluationCase
    category: str | None = None
    runs: list[StrategyRun]


class EvaluationJob(BaseModel):
    job_id: str
    dataset_id: str
    knowledge_base_ids: list[str]
    strategies: list[StrategyName]
    index_ids: list[str]
    baseline_strategy: StrategyName
    correctness_judge_configured: bool
    cases: list[EvaluationCaseResult]
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    status: JobStatus = JobStatus.PENDING
    scorecards: list[StrategyScorecard] = Field(default_factory=list)
    calibration: CalibrationReport | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    started_at: datetime | None = None
    finished_at: datetime | None = None


class Experiment(BaseModel):
    experiment_id: str
    name: str = Field(min_length=1)
    dataset_id: str
    dataset_name: str
    knowledge_base_id: str
    strategies: list[StrategyName]
    index_ids: list[str]
    parameters: StrategyParameterSet
    provider_selections: ProviderSelections
    execution_tuning: ExecutionTuning
    baseline_strategy: StrategyName
    correctness_judge_configured: bool
    cases: list[EvaluationCaseResult]
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    status: JobStatus = JobStatus.PENDING
    scorecards: list[StrategyScorecard] = Field(default_factory=list)
    calibration: CalibrationReport | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    started_at: datetime | None = None
    finished_at: datetime | None = None


class ScorecardDifference(BaseModel):
    strategy: StrategyName
    index_id: str
    metric_deltas: dict[ScorecardMetric, float]


class ExperimentComparison(BaseModel):
    baseline: ExperimentSummary
    comparison: ExperimentSummary
    scorecard_differences: list[ScorecardDifference]


@dataclass(frozen=True)
class CaseBatch:
    case: EvaluationCase
    category: str | None
    batch_job: BatchJob
    batch_request: BatchRequest


@dataclass(frozen=True)
class BatchExecution:
    strategy_factory: StrategyFactory
    components: StrategyComponents
    evaluator: AnswerEvaluator
    tracing: TracingRuntime
    history: ExecutionHistoryStore
    correctness_judge_configured: bool
    execution_tuning: ExecutionTuning
