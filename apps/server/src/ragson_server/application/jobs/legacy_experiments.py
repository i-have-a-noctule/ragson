import re
from datetime import datetime

from pydantic import BaseModel, Field

from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CalibrationReport,
    EvaluationCase,
    MetricSummary,
    ScorecardMetric,
    StrategyScorecard,
)
from ragson_sdk.strategies.schemas import (
    ProviderProvenance,
    RAGResult,
    StrategyName,
    StrategyParameterSet,
)
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.jobs.schemas import (
    CONTENDER_ID_MAXIMUM_LENGTH,
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
    RunStatus,
    StrategyRun,
)
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.infrastructure.app_database.schemas import TESTSET_ID_KEYS, TESTSET_NAME_KEYS

CONTENDER_ID_FORBIDDEN_CHARACTERS = re.compile(r"[^A-Za-z0-9_-]")


class LegacyStrategyRun(BaseModel):
    strategy: StrategyName
    index_id: str
    status: RunStatus
    result: RAGResult | None = None
    error: str | None = None
    evaluation: AnswerEvaluation | None = None
    evaluation_error: str | None = None


class LegacyStrategyScorecard(BaseModel):
    strategy: StrategyName
    index_id: str
    metrics: dict[ScorecardMetric, MetricSummary]
    difference_from_baseline: dict[ScorecardMetric, MetricSummary] = Field(
        default_factory=dict[ScorecardMetric, MetricSummary]
    )


class LegacyEvaluationCaseResult(BaseModel):
    case: EvaluationCase
    category: str | None = None
    runs: list[LegacyStrategyRun]


class LegacyExperiment(BaseModel):
    experiment_id: str
    name: str
    testset_id: str = Field(validation_alias=TESTSET_ID_KEYS)
    testset_name: str = Field(validation_alias=TESTSET_NAME_KEYS)
    knowledge_base_id: str
    strategies: list[StrategyName] = Field(min_length=1)
    index_ids: list[str] = Field(min_length=1)
    parameters: StrategyParameterSet
    provider_selections: ProviderSelections
    execution_tuning: ExecutionTuning
    baseline_strategy: StrategyName
    correctness_judge_configured: bool
    cases: list[LegacyEvaluationCaseResult]
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    status: JobStatus
    scorecards: list[LegacyStrategyScorecard] = Field(default_factory=list)
    calibration: CalibrationReport | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None


def legacy_contender_id(strategy: StrategyName, index_id: str) -> str:
    contender_id = CONTENDER_ID_FORBIDDEN_CHARACTERS.sub("-", f"{strategy}-{index_id}")
    return contender_id[:CONTENDER_ID_MAXIMUM_LENGTH]


def _contenders(legacy: LegacyExperiment) -> list[Contender]:
    return [
        Contender(
            contender_id=legacy_contender_id(strategy, index_id),
            strategy=strategy,
            index_id=index_id,
            parameters=legacy.parameters,
            provider_selections=legacy.provider_selections,
            providers_used=legacy.providers_used,
        )
        for strategy in legacy.strategies
        for index_id in legacy.index_ids
    ]


def _run(legacy_run: LegacyStrategyRun) -> StrategyRun:
    return StrategyRun(
        contender_id=legacy_contender_id(legacy_run.strategy, legacy_run.index_id),
        strategy=legacy_run.strategy,
        index_id=legacy_run.index_id,
        status=legacy_run.status,
        result=legacy_run.result,
        error=legacy_run.error,
        evaluation=legacy_run.evaluation,
        evaluation_error=legacy_run.evaluation_error,
    )


def _scorecard(legacy_scorecard: LegacyStrategyScorecard) -> StrategyScorecard:
    return StrategyScorecard(
        contender_id=legacy_contender_id(legacy_scorecard.strategy, legacy_scorecard.index_id),
        strategy=legacy_scorecard.strategy,
        index_id=legacy_scorecard.index_id,
        metrics=legacy_scorecard.metrics,
        difference_from_baseline=legacy_scorecard.difference_from_baseline,
    )


def experiment_from_legacy(legacy: LegacyExperiment) -> Experiment:
    return Experiment(
        experiment_id=legacy.experiment_id,
        name=legacy.name,
        testset_id=legacy.testset_id,
        testset_name=legacy.testset_name,
        knowledge_base_id=legacy.knowledge_base_id,
        contenders=_contenders(legacy),
        provider_selections=legacy.provider_selections,
        execution_tuning=legacy.execution_tuning,
        baseline_contender_id=legacy_contender_id(legacy.baseline_strategy, legacy.index_ids[0]),
        correctness_judge_configured=legacy.correctness_judge_configured,
        cases=[
            EvaluationCaseResult(
                case=case_result.case,
                category=case_result.category,
                runs=[_run(run) for run in case_result.runs],
            )
            for case_result in legacy.cases
        ],
        providers_used=legacy.providers_used,
        status=legacy.status,
        scorecards=[_scorecard(scorecard) for scorecard in legacy.scorecards],
        calibration=legacy.calibration,
        created_at=legacy.created_at,
        started_at=legacy.started_at,
        finished_at=legacy.finished_at,
    )
