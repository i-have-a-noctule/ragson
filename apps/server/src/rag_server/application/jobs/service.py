import asyncio
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from functools import partial
from operator import attrgetter
from pathlib import Path
from time import perf_counter
from uuid import uuid4

from pydantic import ValidationError

from rag_sdk.core.errors import RagSdkError
from rag_sdk.core.latency import LATENCY_DECIMAL_PLACES, elapsed_milliseconds_since
from rag_sdk.embeddings.schemas import EmbeddingRequest
from rag_sdk.evaluation.aggregation import build_calibration, build_scorecards
from rag_sdk.evaluation.agreement import cross_strategy_agreement
from rag_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    EvaluationCase,
    ScorecardMetric,
    ScoredAnswer,
)
from rag_sdk.strategies.schemas import RAGQuery, RAGResult
from rag_sdk.tracing.schemas import ExecutionScope, RootObservationRequest
from rag_server.application.datasets.service import evaluation_case, select_experiment_cases
from rag_server.application.execution.execution_history import record_batch
from rag_server.application.execution.service import execute_query
from rag_server.application.jobs.errors import UnknownJobError, UnreadableExperimentError
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import (
    BatchExecution,
    BatchJob,
    BatchRequest,
    CaseBatch,
    EvaluationCaseResult,
    Experiment,
    ExperimentComparison,
    ExperimentRequest,
    JobStatus,
    RunStatus,
    ScorecardDifference,
    StrategyRun,
)
from rag_server.infrastructure.app_database.base import ExperimentStore
from rag_server.infrastructure.app_database.errors import AppDatabaseError
from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetCase,
    ExperimentSummary,
    StoredExperiment,
)
from rag_server.infrastructure.connections.errors import ConnectionManagementError
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

RUN_FAILURES = (RagSdkError, ConnectionManagementError, AppDatabaseError)
WARM_UP_TAGS = ("batch", "warm_up")
CROSS_STRATEGY_AGREEMENT_METRIC = "cross_strategy_agreement"
METRIC_DELTA_DECIMAL_PLACES = 4


def plan_strategy_runs(request: BatchRequest) -> list[StrategyRun]:
    return [
        StrategyRun(strategy=strategy, index_id=index_id)
        for strategy in request.strategies
        for index_id in request.index_ids
    ]


def create_batch_job(request: BatchRequest) -> BatchJob:
    return BatchJob(
        job_id=uuid4().hex,
        query=request.query,
        knowledge_base_ids=request.knowledge_base_ids,
        strategies=list(request.strategies),
        index_ids=list(request.index_ids),
        runs=plan_strategy_runs(request),
    )


def _execute_query(
    run_query: RAGQuery, execution: BatchExecution, scope: ExecutionScope
) -> RAGResult:
    return execute_query(
        run_query,
        strategy=execution.strategy_factory.build(run_query, execution.components),
        provenance=execution.components.provenance,
        tracing=execution.tracing,
        scope=scope,
    )


async def _execute_run(
    run: StrategyRun,
    request: BatchRequest,
    execution: BatchExecution,
    scope: ExecutionScope,
    job_id: str,
) -> None:
    run.status = RunStatus.RUNNING
    run_query = RAGQuery(
        query=request.query,
        strategy=run.strategy,
        knowledge_base_ids=tuple(request.knowledge_base_ids),
        index_id=run.index_id,
        parameters=request.parameters,
        concept_filter=request.concept_filter,
    )
    try:
        run.result = await asyncio.to_thread(_execute_query, run_query, execution, scope)
        run.status = RunStatus.DONE
    except RUN_FAILURES as error:
        run.error = str(error)
        run.status = RunStatus.FAILED
        logger.exception(
            "batch_run_failed", job_id=job_id, strategy=run.strategy, index_id=run.index_id
        )


async def _guarded_run(
    run: StrategyRun,
    request: BatchRequest,
    execution: BatchExecution,
    scope: ExecutionScope,
    job_id: str,
    run_gate: asyncio.Semaphore,
) -> None:
    async with run_gate:
        await _execute_run(run, request, execution, scope, job_id)


def _warm_up_embeddings(execution: BatchExecution, query: str, session_id: str) -> float:
    embedding_model = execution.components.embedding_model
    root_request = RootObservationRequest(
        name="embedding.warm_up",
        input=query,
        metadata={"embedding_model": embedding_model.model_name},
        tags=WARM_UP_TAGS,
        session_id=session_id,
    )
    with execution.tracing.root_observation(root_request):
        started = perf_counter()
        embedding_model.embed(EmbeddingRequest(texts=(query,), input_type="query"))
        return round(elapsed_milliseconds_since(started), LATENCY_DECIMAL_PLACES)


async def _record_embedding_warm_up(
    job: BatchJob, request: BatchRequest, execution: BatchExecution
) -> None:
    try:
        job.embedding_warm_up_ms = await asyncio.to_thread(
            _warm_up_embeddings, execution, request.query, job.job_id
        )
    except RagSdkError:
        logger.exception("embedding_warm_up_failed", job_id=job.job_id)


async def _evaluate_run(
    run: StrategyRun,
    result: RAGResult,
    case: EvaluationCase | None,
    execution: BatchExecution,
    job_id: str,
) -> None:
    try:
        run.evaluation = await asyncio.to_thread(
            execution.evaluator.evaluate, AnswerEvaluationRequest(result=result, case=case)
        )
    except RagSdkError as error:
        run.evaluation_error = str(error)
        logger.exception(
            "run_evaluation_failed", job_id=job_id, strategy=run.strategy, index_id=run.index_id
        )


def _with_cross_strategy_agreement(
    evaluation: AnswerEvaluation, agreement: float | None
) -> AnswerEvaluation:
    return evaluation.model_copy(
        update={
            "reference_free_metrics": {
                **evaluation.reference_free_metrics,
                CROSS_STRATEGY_AGREEMENT_METRIC: agreement,
            }
        }
    )


async def _evaluate_runs(
    runs: Sequence[StrategyRun],
    execution: BatchExecution,
    job_id: str,
    case: EvaluationCase | None,
) -> None:
    for run in runs:
        if run.result is not None:
            await _evaluate_run(run, run.result, case, execution, job_id)
    evaluated_runs = [
        (run, run.result, run.evaluation)
        for run in runs
        if run.result is not None and run.evaluation is not None
    ]
    agreements = cross_strategy_agreement([result.answer for _, result, _ in evaluated_runs])
    for (run, result, evaluation), agreement in zip(evaluated_runs, agreements, strict=True):
        run.evaluation = _with_cross_strategy_agreement(evaluation, agreement)
        execution.evaluator.record_scores(run.evaluation, trace_id=result.trace_id)


async def run_batch_job(
    job: BatchJob,
    request: BatchRequest,
    execution: BatchExecution,
    case: EvaluationCase | None = None,
) -> None:
    job.status = JobStatus.RUNNING
    job.started_at = datetime.now(UTC)
    scope = ExecutionScope(mode="batch", session_id=job.job_id)
    await _record_embedding_warm_up(job, request, execution)
    run_gate = asyncio.Semaphore(execution.execution_tuning.max_concurrent_runs)
    async with asyncio.TaskGroup() as task_group:
        for run in job.runs:
            task_group.create_task(
                _guarded_run(run, request, execution, scope, job.job_id, run_gate)
            )
    await _evaluate_runs(job.runs, execution, job.job_id, case)
    succeeded_runs = [run for run in job.runs if run.status is RunStatus.DONE]
    job.status = JobStatus.COMPLETED if succeeded_runs else JobStatus.FAILED
    job.finished_at = datetime.now(UTC)
    logger.info(
        "batch_job_completed",
        job_id=job.job_id,
        status=job.status.value,
        runs_succeeded=len(succeeded_runs),
        runs_failed=len(job.runs) - len(succeeded_runs),
    )


async def _record_execution(record: Callable[[], None], job_id: str) -> None:
    try:
        await asyncio.to_thread(record)
    except AppDatabaseError:
        logger.exception("execution_not_recorded", job_id=job_id)


def _fail_if_unfinished(job: BatchJob | Experiment) -> None:
    # An unexpected error must still settle the job, or it stays RUNNING and blocks eviction.
    if job.finished_at is None:
        job.status = JobStatus.FAILED
        job.finished_at = datetime.now(UTC)


async def _run_and_record_batch_job(
    job: BatchJob, request: BatchRequest, execution: BatchExecution
) -> None:
    try:
        await run_batch_job(job, request, execution)
    finally:
        _fail_if_unfinished(job)
    await _record_execution(partial(record_batch, execution.history, job), job.job_id)


def submit_batch_job(
    registry: JobRegistry[BatchJob], request: BatchRequest, execution: BatchExecution
) -> BatchJob:
    job = create_batch_job(request)
    job.providers_used = list(execution.components.provenance)
    registry.track(job, _run_and_record_batch_job(job, request, execution))
    return job


def plan_case_batches(request: ExperimentRequest, cases: Sequence[DatasetCase]) -> list[CaseBatch]:
    case_batches: list[CaseBatch] = []
    for dataset_case in cases:
        batch_request = BatchRequest(
            query=dataset_case.question,
            knowledge_base_ids=[request.knowledge_base_id],
            strategies=request.strategies,
            index_ids=request.index_ids,
            providers=request.providers,
            parameters=request.parameters,
        )
        case_batches.append(
            CaseBatch(
                case=evaluation_case(dataset_case),
                category=dataset_case.category,
                batch_job=create_batch_job(batch_request),
                batch_request=batch_request,
            )
        )
    return case_batches


def _scored_answers(case_batches: Sequence[CaseBatch]) -> list[ScoredAnswer]:
    return [
        ScoredAnswer(
            case_id=case_batch.case.case_id,
            strategy=run.strategy,
            index_id=run.index_id,
            evaluation=run.evaluation,
            latency_ms=run.result.latency_ms,
            total_tokens=run.result.token_usage.prompt_tokens
            + run.result.token_usage.completion_tokens,
        )
        for case_batch in case_batches
        for run in case_batch.batch_job.runs
        if run.evaluation is not None and run.result is not None
    ]


async def _run_scored_job(
    record: Experiment, case_batches: Sequence[CaseBatch], execution: BatchExecution
) -> list[ScoredAnswer]:
    record.status = JobStatus.RUNNING
    record.started_at = datetime.now(UTC)
    for case_batch in case_batches:
        await run_batch_job(
            case_batch.batch_job, case_batch.batch_request, execution, case=case_batch.case
        )
    scored_answers = _scored_answers(case_batches)
    record.scorecards = build_scorecards(
        scored_answers,
        record.baseline_strategy,
        random_seed=execution.execution_tuning.random_seed,
    )
    record.calibration = build_calibration(scored_answers)
    execution.tracing.flush()
    record.status = JobStatus.COMPLETED if scored_answers else JobStatus.FAILED
    record.finished_at = datetime.now(UTC)
    return scored_answers


def experiment_summary(experiment: Experiment) -> ExperimentSummary:
    return ExperimentSummary(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        dataset_id=experiment.dataset_id,
        dataset_name=experiment.dataset_name,
        knowledge_base_id=experiment.knowledge_base_id,
        strategies=tuple(experiment.strategies),
        status=experiment.status.value,
        created_at=experiment.created_at,
        finished_at=experiment.finished_at,
    )


def stored_experiment(experiment: Experiment) -> StoredExperiment:
    return StoredExperiment(
        summary=experiment_summary(experiment), payload_json=experiment.model_dump_json()
    )


async def _run_and_record_experiment(
    experiment: Experiment,
    case_batches: Sequence[CaseBatch],
    execution: BatchExecution,
    store: ExperimentStore,
) -> None:
    try:
        scored_answers = await _run_scored_job(experiment, case_batches, execution)
        if experiment.status is JobStatus.COMPLETED:
            logger.info(
                "experiment_completed",
                experiment_id=experiment.experiment_id,
                name=experiment.name,
                answers_scored=len(scored_answers),
            )
        else:
            logger.error(
                "experiment_failed",
                experiment_id=experiment.experiment_id,
                name=experiment.name,
            )
    finally:
        _fail_if_unfinished(experiment)
        await _record_execution(
            partial(store.save, stored_experiment(experiment)), experiment.experiment_id
        )


def submit_experiment_job(
    experiments_registry: JobRegistry[Experiment],
    request: ExperimentRequest,
    *,
    dataset: Dataset,
    knowledge_bases_directory: Path,
    execution: BatchExecution,
    store: ExperimentStore,
) -> Experiment:
    cases = select_experiment_cases(
        dataset,
        knowledge_base_id=request.knowledge_base_id,
        case_ids=request.case_ids,
        knowledge_base_root=knowledge_bases_directory / request.knowledge_base_id,
    )
    case_batches = plan_case_batches(request, cases)
    experiment = Experiment(
        experiment_id=uuid4().hex,
        name=request.name,
        dataset_id=dataset.dataset_id,
        dataset_name=dataset.name,
        knowledge_base_id=request.knowledge_base_id,
        strategies=list(request.strategies),
        index_ids=list(request.index_ids),
        parameters=request.parameters,
        provider_selections=request.providers,
        execution_tuning=execution.execution_tuning,
        baseline_strategy=request.baseline_strategy or request.strategies[0],
        correctness_judge_configured=execution.correctness_judge_configured,
        providers_used=list(execution.components.provenance),
        cases=[
            EvaluationCaseResult(
                case=case_batch.case, category=case_batch.category, runs=case_batch.batch_job.runs
            )
            for case_batch in case_batches
        ],
    )
    logger.info(
        "experiment_submitted",
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        dataset_id=experiment.dataset_id,
        knowledge_base_id=experiment.knowledge_base_id,
        case_count=len(case_batches),
    )
    experiments_registry.track(
        experiment, _run_and_record_experiment(experiment, case_batches, execution, store)
    )
    return experiment


def load_experiment(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        stored_experiment_record = store.get(experiment_id)
    try:
        return Experiment.model_validate_json(stored_experiment_record.payload_json)
    except ValidationError as error:
        raise UnreadableExperimentError(experiment_id=experiment_id) from error


def list_experiment_summaries(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, limit: int
) -> list[ExperimentSummary]:
    summaries_by_id = {summary.experiment_id: summary for summary in store.list_summaries(limit)}
    for tracked_experiment in experiments_registry.tracked_jobs():
        summaries_by_id[tracked_experiment.experiment_id] = experiment_summary(tracked_experiment)
    newest_first = sorted(summaries_by_id.values(), key=attrgetter("created_at"), reverse=True)
    return newest_first[:limit]


def build_experiment_comparison(
    baseline: Experiment, comparison: Experiment
) -> ExperimentComparison:
    baseline_metrics = {
        (scorecard.strategy, scorecard.index_id): scorecard.metrics
        for scorecard in baseline.scorecards
    }
    scorecard_differences: list[ScorecardDifference] = []
    for comparison_scorecard in comparison.scorecards:
        baseline_scorecard_metrics = baseline_metrics.get(
            (comparison_scorecard.strategy, comparison_scorecard.index_id)
        )
        if baseline_scorecard_metrics is None:
            continue
        metric_deltas: dict[ScorecardMetric, float] = {
            metric: round(
                metric_summary.mean - baseline_scorecard_metrics[metric].mean,
                METRIC_DELTA_DECIMAL_PLACES,
            )
            for metric, metric_summary in comparison_scorecard.metrics.items()
            if metric in baseline_scorecard_metrics
        }
        scorecard_differences.append(
            ScorecardDifference(
                strategy=comparison_scorecard.strategy,
                index_id=comparison_scorecard.index_id,
                metric_deltas=metric_deltas,
            )
        )
    return ExperimentComparison(
        baseline=experiment_summary(baseline),
        comparison=experiment_summary(comparison),
        scorecard_differences=scorecard_differences,
    )
