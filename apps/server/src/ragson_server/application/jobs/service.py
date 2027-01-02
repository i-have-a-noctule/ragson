import asyncio
from collections import Counter
from collections.abc import Mapping, Sequence
from contextlib import aclosing
from datetime import UTC, datetime
from operator import attrgetter
from pathlib import Path
from time import monotonic, perf_counter
from typing import NamedTuple
from uuid import uuid4

from pydantic import ConfigDict, Field, ValidationError

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import overridden_call_attempts
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import ProviderAccountPausedError, RagSdkError
from ragson_sdk.core.latency import LATENCY_DECIMAL_PLACES, elapsed_milliseconds_since
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.core.usage_recording import recording_usage
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.evaluation.aggregation import build_calibration, build_scorecards
from ragson_sdk.evaluation.agreement import cross_strategy_agreement
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    EvaluationCase,
    JudgePrompt,
    ScorecardMetric,
    ScoredAnswer,
    ScoringSwitches,
    StrategyScorecard,
)
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.strategies.catalog import STRATEGY_CLASSES
from ragson_sdk.strategies.schemas import (
    AuditStage,
    RAGQuery,
    RAGResult,
    StrategyRequirement,
    TraceStep,
)
from ragson_sdk.tracing.schemas import ExecutionScope, RootObservationRequest
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.evaluation.custom_scoring import CustomScoringRequest
from ragson_server.application.evaluators.schemas import StoredEvaluator
from ragson_server.application.execution.service import execute_query
from ragson_server.application.jobs.contenders import (
    contender_names,
    matching_baseline_contender,
    plan_rescore_execution,
    providers_used_by,
    runs_the_same_configuration,
    unique_strategies,
    uses_index,
)
from ragson_server.application.jobs.errors import (
    ExperimentNotRescorableError,
    ExperimentNotResumableError,
    ExperimentNotRunningError,
    ExperimentStillRunningError,
    ExperimentStoppedError,
    UnknownJobError,
    UnreadableExperimentError,
)
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import (
    Contender,
    ContenderExecution,
    EvaluationCaseResult,
    ExecutionForSelections,
    Experiment,
    ExperimentComparison,
    ExperimentExecution,
    ExperimentRequest,
    JobStatus,
    JudgeProvenance,
    RunStatus,
    ScorecardDifference,
    StrategyRun,
)
from ragson_server.application.testsets.service import evaluation_case, select_experiment_cases
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import (
    ExperimentSummary,
    StoredExperiment,
    StoredRun,
    Testset,
)
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RUN_FAILURES = (RagSdkError, ConnectionManagementError, AppDatabaseError)
WARM_UP_TAGS = ("batch", "warm_up")
CROSS_STRATEGY_AGREEMENT_METRIC = "cross_strategy_agreement"
CHECKPOINT_INTERVAL_SECONDS = 5.0
UNFINISHED_STATUSES = frozenset({JobStatus.PENDING, JobStatus.RUNNING})
RESCORABLE_STATUSES = frozenset({JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED})
UNFINISHED_RUN_STATUSES = frozenset({RunStatus.PENDING, RunStatus.RUNNING})
# A run that waits for its first answer, or one that a stop or a cancel ended before it answered.
MISSING_RUN_STATUSES = frozenset({RunStatus.PENDING, RunStatus.CANCELLED})
RESCORE_CANCELLED_REASON = "the re-score was cancelled"
INTERRUPTED_RUN_ERROR = "interrupted"
RESULT_NOT_SAVED_REASON = "the result could not be saved"
FINAL_SAVE_ATTEMPTS = 3
FINAL_SAVE_RETRY_DELAY_SECONDS = 0.25


class RunKey(NamedTuple):
    case_position: int
    run_position: int


class ExperimentCheckpoint:
    """Saves the new answers at most once per interval, so a restart keeps the finished ones."""

    def __init__(self, experiment: Experiment, store: ExperimentStore) -> None:
        self._experiment = experiment
        self._store = store
        self._lock = asyncio.Lock()
        self._last_saved_at = monotonic()
        self._saved_runs: dict[RunKey, StrategyRun] = {}

    async def save_if_due(self) -> None:
        if not self._is_due():
            return
        async with self._lock:
            if self._is_due():
                await self._save_holding_lock()

    def _is_due(self) -> bool:
        return monotonic() - self._last_saved_at >= CHECKPOINT_INTERVAL_SECONDS

    async def _save_holding_lock(self) -> None:
        snapshot = experiment_snapshot(self._experiment)
        changed_runs = await run_blocking(
            BlockingPool.FILES_AND_CPU, _changed_runs, snapshot, self._saved_runs
        )
        if await _save_progress(snapshot, changed_runs, self._store):
            self._saved_runs.update(changed_runs)
        self._last_saved_at = monotonic()


def _contender_query(contender: Contender, question: str, knowledge_base_id: str) -> RAGQuery:
    return RAGQuery(
        query=question,
        strategy=contender.strategy,
        knowledge_base_ids=(knowledge_base_id,),
        index_id=contender.index_id,
        parameters=contender.parameters,
        query_enrichment=contender.query_enrichment,
        answer_approach=contender.answer_approach,
    )


async def _execute_query(
    run_query: RAGQuery,
    contender_execution: ContenderExecution,
    execution: ExperimentExecution,
    scope: ExecutionScope,
) -> RAGResult:
    components = contender_execution.components
    return await execute_query(
        run_query,
        strategy=await execution.strategy_factory.build(run_query, components),
        provenance=components.provenance,
        tracing=execution.tracing,
        scope=scope,
    )


async def _execute_run(
    run: StrategyRun,
    run_query: RAGQuery,
    contender_execution: ContenderExecution,
    execution: ExperimentExecution,
    scope: ExecutionScope,
    experiment_id: str,
) -> None:
    run.status = RunStatus.RUNNING
    try:
        run.result = await _execute_query(run_query, contender_execution, execution, scope)
        run.status = RunStatus.DONE
    except ProviderAccountPausedError:
        run.status = RunStatus.PENDING
        raise
    except RUN_FAILURES as error:
        run.error = str(error)
        run.status = RunStatus.FAILED
        logger.exception(
            "experiment_run_failed",
            experiment_id=experiment_id,
            contender_id=run.contender_id,
            strategy=run.strategy,
            index_id=run.index_id,
        )


def _record_unexpected_failure(run: StrategyRun, error: Exception) -> None:
    detail = str(error)
    error_name = type(error).__name__
    message = (
        f"unexpected error: {error_name}: {detail}" if detail else f"unexpected error: {error_name}"
    )
    if run.result is None:
        run.status = RunStatus.FAILED
        run.error = message
        return
    run.evaluation_error = message


async def _run_and_evaluate(
    run_slots: asyncio.Semaphore,
    run: StrategyRun,
    run_query: RAGQuery,
    contender_execution: ContenderExecution,
    execution: ExperimentExecution,
    scope: ExecutionScope,
    case: EvaluationCase,
    experiment_id: str,
) -> None:
    connection_ids = [
        provenance.connection_id for provenance in contender_execution.components.provenance
    ]
    async with run_slots, execution.connection_gates.hold(connection_ids):
        with (
            overridden_call_attempts(execution.execution_tuning.provider_max_attempts),
            recording_usage() as usage_recorder,
        ):
            try:
                if run.result is None:
                    await _execute_run(
                        run, run_query, contender_execution, execution, scope, experiment_id
                    )
                if run.result is not None:
                    await _evaluate_run(run, run.result, case, execution, experiment_id)
            except ProviderAccountPausedError:
                raise
            # Run boundary: one broken run must not cancel the other cases.
            except Exception as error:
                _record_unexpected_failure(run, error)
                logger.exception(
                    "experiment_run_crashed",
                    experiment_id=experiment_id,
                    contender_id=run.contender_id,
                    strategy=run.strategy,
                    index_id=run.index_id,
                )
            if run.status is RunStatus.FAILED:
                run.usage = usage_recorder.total


def _distinct_embedding_models(execution: ExperimentExecution) -> list[EmbeddingModel]:
    embedding_models_by_name = {
        contender_execution.components.embedding_model.model_name: (
            contender_execution.components.embedding_model
        )
        for contender_execution in execution.contenders
        if uses_index(contender_execution.contender.strategy)
    }
    return list(embedding_models_by_name.values())


async def _warm_up_embeddings(
    embedding_model: EmbeddingModel, execution: ExperimentExecution, query: str, session_id: str
) -> tuple[float, ModelUsage]:
    root_request = RootObservationRequest(
        name="embedding.warm_up",
        input=query,
        metadata={"embedding_model": embedding_model.model_name},
        tags=WARM_UP_TAGS,
        session_id=session_id,
    )
    with execution.tracing.root_observation(root_request):
        started = perf_counter()
        embedding = await embedding_model.embed(
            EmbeddingRequest(texts=(query,), input_type="query")
        )
        return round(elapsed_milliseconds_since(started), LATENCY_DECIMAL_PLACES), embedding.usage


async def _warm_up_every_embedding_model(
    experiment: Experiment, execution: ExperimentExecution
) -> None:
    if not experiment.cases:
        return
    query = experiment.cases[0].case.question
    for embedding_model in _distinct_embedding_models(execution):
        try:
            warm_up_ms, warm_up_usage = await _warm_up_embeddings(
                embedding_model, execution, query, experiment.experiment_id
            )
        except RagSdkError:
            logger.exception(
                "embedding_warm_up_failed",
                experiment_id=experiment.experiment_id,
                embedding_model=embedding_model.model_name,
            )
            continue
        logger.info(
            "embedding_warm_up_finished",
            experiment_id=experiment.experiment_id,
            embedding_model=embedding_model.model_name,
            warm_up_ms=warm_up_ms,
            prompt_tokens=warm_up_usage.prompt_tokens,
            cost_usd=warm_up_usage.cost_usd,
        )


def _distinct_rerankers(execution: ExperimentExecution) -> list[Reranker]:
    rerankers_by_name = {
        contender_execution.components.reranker.model_name: contender_execution.components.reranker
        for contender_execution in execution.contenders
        if contender_execution.components.reranker is not None
        and StrategyRequirement.RERANKER
        in STRATEGY_CLASSES[contender_execution.contender.strategy].requirements
    }
    return list(rerankers_by_name.values())


async def _warm_up_local_models(experiment: Experiment, execution: ExperimentExecution) -> None:
    """Loads local weights before the first case, so the first runs do not time the load."""
    for reranker in _distinct_rerankers(execution):
        try:
            await reranker.warm_up()
        except RagSdkError:
            logger.exception(
                "model_warm_up_failed",
                experiment_id=experiment.experiment_id,
                model=reranker.model_name,
            )
    try:
        await execution.evaluator.warm_up(execution.scoring)
    except RagSdkError:
        logger.exception("scoring_warm_up_failed", experiment_id=experiment.experiment_id)


async def _warm_up_files(experiment: Experiment, execution: ExperimentExecution) -> None:
    """Loads the files that an idle time freed, so the first runs do not time the load."""
    if all(uses_index(contender.strategy) for contender in experiment.contenders):
        return
    try:
        await execution.strategy_factory.warm_up_files(experiment.knowledge_base_id)
    except (RagSdkError, OSError):
        logger.exception("files_warm_up_failed", experiment_id=experiment.experiment_id)


async def _evaluate_run(
    run: StrategyRun,
    result: RAGResult,
    case: EvaluationCase,
    execution: ExperimentExecution,
    experiment_id: str,
) -> None:
    # A stop between the two steps must leave the run without an evaluation, so a resume scores it.
    evaluation: AnswerEvaluation | None = None
    try:
        evaluation = await execution.evaluator.evaluate(
            AnswerEvaluationRequest(
                result=result,
                case=case,
                scoring=execution.scoring,
                judge_prompts=execution.judge_prompts,
            )
        )
        run.evaluation = await execution.custom_scoring.scored(
            CustomScoringRequest(evaluation=evaluation, result=result, case=case)
        )
    except ProviderAccountPausedError:
        raise
    except RagSdkError as error:
        run.evaluation = evaluation
        run.evaluation_error = str(error)
        logger.exception(
            "run_evaluation_failed",
            experiment_id=experiment_id,
            contender_id=run.contender_id,
            strategy=run.strategy,
            index_id=run.index_id,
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


def _add_agreement(runs: Sequence[StrategyRun]) -> None:
    evaluated_runs = [
        (run, run.result, run.evaluation)
        for run in runs
        if run.result is not None and run.evaluation is not None
    ]
    agreements = cross_strategy_agreement([result.answer for _, result, _ in evaluated_runs])
    for (run, _, evaluation), agreement in zip(evaluated_runs, agreements, strict=True):
        run.evaluation = _with_cross_strategy_agreement(evaluation, agreement)


def _record_agreement(runs: Sequence[StrategyRun], execution: ExperimentExecution) -> None:
    _add_agreement(runs)
    for run in runs:
        if run.result is not None and run.evaluation is not None:
            execution.evaluator.record_scores(run.evaluation, trace_id=run.result.trace_id)


def _case_session_id(experiment_id: str, case_id: str) -> str:
    return f"{experiment_id}:{case_id}"


def _is_missing(run: StrategyRun) -> bool:
    lacks_evaluation = run.evaluation is None and run.evaluation_error is None
    return run.status in MISSING_RUN_STATUSES or (run.result is not None and lacks_evaluation)


async def _run_case(
    case_result: EvaluationCaseResult,
    experiment: Experiment,
    execution: ExperimentExecution,
    run_slots: asyncio.Semaphore,
    checkpoint: ExperimentCheckpoint,
) -> None:
    case = case_result.case
    scope = ExecutionScope(
        mode="batch", session_id=_case_session_id(experiment.experiment_id, case.case_id)
    )
    async with asyncio.TaskGroup() as task_group:
        for run, contender_execution in zip(case_result.runs, execution.contenders, strict=True):
            if not _is_missing(run):
                continue
            run_query = _contender_query(
                contender_execution.contender, case.question, experiment.knowledge_base_id
            )
            task_group.create_task(
                _run_and_evaluate(
                    run_slots,
                    run,
                    run_query,
                    contender_execution,
                    execution,
                    scope,
                    case,
                    experiment.experiment_id,
                )
            )
    _record_agreement(case_result.runs, execution)
    await checkpoint.save_if_due()
    succeeded_runs = [run for run in case_result.runs if run.status is RunStatus.DONE]
    logger.info(
        "experiment_case_completed",
        experiment_id=experiment.experiment_id,
        case_id=case.case_id,
        runs_succeeded=len(succeeded_runs),
        runs_failed=len(case_result.runs) - len(succeeded_runs),
    )


def _scored_answers(experiment: Experiment) -> list[ScoredAnswer]:
    return [
        ScoredAnswer(
            case_id=case_result.case.case_id,
            contender_id=run.contender_id,
            strategy=run.strategy,
            index_id=run.index_id,
            evaluation=run.evaluation,
            used_fallback=bool(run.result.fallbacks),
            latency_ms=run.result.latency_ms,
            total_tokens=run.result.token_usage.prompt_tokens
            + run.result.token_usage.completion_tokens,
            cost_usd=run.result.token_usage.cost_usd,
            cost_is_estimated=run.result.token_usage.cost_is_estimated,
            latency_breakdown=run.result.latency_breakdown,
            category=case_result.category,
        )
        for case_result in experiment.cases
        for run in case_result.runs
        if run.result is not None
    ]


def _run_counts(experiment: Experiment) -> Counter[str]:
    return Counter(run.contender_id for case_result in experiment.cases for run in case_result.runs)


def _judge_provenance(
    experiment: Experiment, execution: ExperimentExecution
) -> JudgeProvenance | None:
    judge_identity = execution.evaluator.judge_identity_for(execution.judge_prompts)
    makes_decision_calls = execution.scoring.judge or bool(execution.custom_scoring.evaluators)
    if judge_identity is None or not makes_decision_calls:
        return None
    evaluations = [
        run.evaluation
        for case_result in experiment.cases
        for run in case_result.runs
        if run.evaluation is not None
    ]
    judge_usages = [
        evaluation.judge_usage for evaluation in evaluations if evaluation.judge_usage is not None
    ]
    evaluator_usages = [
        evaluation.custom_usage for evaluation in evaluations if evaluation.custom_usage is not None
    ]
    context_similarity_usages = [
        evaluation.context_similarity_usage
        for evaluation in evaluations
        if evaluation.context_similarity_usage is not None
    ]
    return JudgeProvenance(
        model=judge_identity.model_name,
        prompt_version=judge_identity.prompt_version,
        judged_answer_count=len(judge_usages),
        cost_usd=summed_usage([*judge_usages, *context_similarity_usages]).cost_usd,
        evaluator_cost_usd=summed_usage(evaluator_usages).cost_usd if evaluator_usages else None,
    )


def _contender_prompt_versions(experiment: Experiment, contender_id: str) -> dict[str, str]:
    versions: dict[str, str] = {}
    for case_result in experiment.cases:
        for run in case_result.runs:
            if run.contender_id == contender_id and run.result is not None:
                versions.update(run.result.prompt_versions)
    return dict(sorted(versions.items()))


def _finished_scoring(experiment: Experiment, execution: ExperimentExecution) -> list[ScoredAnswer]:
    for contender in experiment.contenders:
        contender.prompt_versions = _contender_prompt_versions(experiment, contender.contender_id)
    scored_answers = _scored_answers(experiment)
    experiment.scorecards = build_scorecards(
        scored_answers,
        experiment.baseline_contender_id,
        run_counts=_run_counts(experiment),
        random_seed=execution.execution_tuning.random_seed,
    )
    experiment.calibration = build_calibration(scored_answers)
    experiment.judge = _judge_provenance(experiment, execution)
    return scored_answers


async def _run_every_case(
    experiment: Experiment, execution: ExperimentExecution, checkpoint: ExperimentCheckpoint
) -> None:
    run_slots = asyncio.Semaphore(execution.execution_tuning.max_concurrent_runs)
    try:
        async with asyncio.TaskGroup() as task_group:
            for case_result in experiment.cases:
                if any(_is_missing(run) for run in case_result.runs):
                    task_group.create_task(
                        _run_case(case_result, experiment, execution, run_slots, checkpoint)
                    )
    except ExceptionGroup as failures:
        raise _stop_or_failure(failures) from failures


def _stop_or_failure(
    failures: ExceptionGroup[Exception],
) -> ExperimentStoppedError | ExceptionGroup[Exception]:
    paused = failures.subgroup(ProviderAccountPausedError)
    if paused is None:
        return failures
    return ExperimentStoppedError(_as_sentence(_first_message_of(paused)))


def _first_message_of(failures: ExceptionGroup[Exception]) -> str:
    first = failures.exceptions[0]
    return _first_message_of(first) if isinstance(first, ExceptionGroup) else str(first)


def _as_sentence(message: str) -> str:
    return f"{message[:1].upper()}{message[1:]}"


async def _run_experiment(
    experiment: Experiment, execution: ExperimentExecution, checkpoint: ExperimentCheckpoint
) -> list[ScoredAnswer]:
    experiment.status = JobStatus.RUNNING
    experiment.started_at = datetime.now(UTC)
    await _warm_up_every_embedding_model(experiment, execution)
    await _warm_up_local_models(experiment, execution)
    await _warm_up_files(experiment, execution)
    await _run_every_case(experiment, execution, checkpoint)
    # A cancel of this last step would throw away the scores of answers that are all there.
    scored_answers = await finish_before_cancel(
        run_blocking(BlockingPool.FILES_AND_CPU, _finished_scoring, experiment, execution)
    )
    await run_blocking(BlockingPool.FILES_AND_CPU, execution.tracing.flush)
    return scored_answers


def experiment_summary(experiment: Experiment) -> ExperimentSummary:
    return ExperimentSummary(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        testset_id=experiment.testset_id,
        testset_name=experiment.testset_name,
        knowledge_base_id=experiment.knowledge_base_id,
        strategies=unique_strategies(experiment.contenders),
        contender_names=contender_names(experiment.contenders),
        status=experiment.status.value,
        created_at=experiment.created_at,
        finished_at=experiment.finished_at,
    )


def _settled_runs(experiment: Experiment) -> dict[RunKey, StrategyRun]:
    return {
        RunKey(case_position, run_position): run
        for case_position, case_result in enumerate(experiment.cases)
        for run_position, run in enumerate(case_result.runs)
        if run.status not in UNFINISHED_RUN_STATUSES
    }


def _changed_runs(
    experiment: Experiment, saved_runs: Mapping[RunKey, StrategyRun]
) -> dict[RunKey, StrategyRun]:
    return {
        run_key: run
        for run_key, run in _settled_runs(experiment).items()
        if run != saved_runs.get(run_key)
    }


def _with_run_outlines(experiment: Experiment) -> Experiment:
    return experiment.model_copy(
        update={
            "cases": [
                case_result.model_copy(
                    update={
                        "runs": [
                            run.model_copy(update={"result": None, "evaluation": None})
                            for run in case_result.runs
                        ]
                    }
                )
                for case_result in experiment.cases
            ]
        }
    )


def _stored_with_runs(
    experiment: Experiment, runs: Mapping[RunKey, StrategyRun]
) -> StoredExperiment:
    return StoredExperiment(
        summary=experiment_summary(experiment),
        payload_json=_with_run_outlines(experiment).model_dump_json(),
        runs=tuple(
            StoredRun(
                case_position=case_position,
                run_position=run_position,
                payload_json=run.model_dump_json(),
            )
            for (case_position, run_position), run in runs.items()
        ),
    )


def stored_experiment(experiment: Experiment) -> StoredExperiment:
    return _stored_with_runs(experiment, _settled_runs(experiment))


def _stored_progress(
    experiment: Experiment, changed_runs: Mapping[RunKey, StrategyRun]
) -> StoredExperiment:
    return _stored_with_runs(experiment, changed_runs).model_copy(
        update={"holds_only_changed_runs": True}
    )


def experiment_snapshot(experiment: Experiment) -> Experiment:
    """The runs replace their result and evaluation, so a copy of each run is enough."""
    return experiment.model_copy(
        update={
            "cases": [
                case_result.model_copy(
                    update={"runs": [run.model_copy() for run in case_result.runs]}
                )
                for case_result in experiment.cases
            ]
        }
    )


async def _save_progress(
    snapshot: Experiment, changed_runs: Mapping[RunKey, StrategyRun], store: ExperimentStore
) -> bool:
    record = await run_blocking(
        BlockingPool.FILES_AND_CPU, _stored_progress, snapshot, changed_runs
    )
    try:
        await store.save(record)
    except AppDatabaseError:
        logger.exception("experiment_not_saved", experiment_id=snapshot.experiment_id)
        return False
    return True


async def _save_strictly(experiment: Experiment, store: ExperimentStore) -> bool:
    """Saves a settled result, retrying a failed save, since a checkpoint can not replace it."""
    record = await run_blocking(
        BlockingPool.FILES_AND_CPU, stored_experiment, experiment_snapshot(experiment)
    )
    for attempt in range(1, FINAL_SAVE_ATTEMPTS + 1):
        try:
            await store.save(record)
        except AppDatabaseError:
            logger.exception(
                "experiment_result_not_saved",
                experiment_id=experiment.experiment_id,
                attempt=attempt,
            )
            if attempt < FINAL_SAVE_ATTEMPTS:
                await asyncio.sleep(FINAL_SAVE_RETRY_DELAY_SECONDS * 2 ** (attempt - 1))
            continue
        return True
    return False


async def _save_settled(
    experiment: Experiment,
    store: ExperimentStore,
    experiments_registry: JobRegistry[Experiment],
    *,
    status: JobStatus,
    finished_at: datetime | None,
) -> bool:
    saved_name: str | None = None
    # A rename during the save only reaches the live experiment, so the new name needs a save too.
    while saved_name != experiment.name:
        settled = experiment.model_copy(update={"status": status, "finished_at": finished_at})
        if not await _save_strictly(settled, store):
            return False
        saved_name = settled.name
    # Only a saved result leaves the memory: an unsaved one exists nowhere else. An await between
    # the last name check and this line would lose a rename.
    experiments_registry.forget(experiment.experiment_id)
    return True


async def _save_then_settle(
    experiment: Experiment,
    store: ExperimentStore,
    experiments_registry: JobRegistry[Experiment],
    *,
    status: JobStatus,
    finished_at: datetime | None,
) -> bool:
    """Settles the experiment and says whether its store holds the settled result."""
    saved = False
    # A settled status invites a re-score or a delete, and both are refused while the job saves.
    try:
        # A cancel that arrives now must not stop the save of the result it wants to keep.
        saved = await finish_before_cancel(
            _save_settled(
                experiment, store, experiments_registry, status=status, finished_at=finished_at
            )
        )
    finally:
        experiment.status = status
        experiment.finished_at = finished_at
    return saved


async def _run_and_record_experiment(
    experiment: Experiment,
    execution: ExperimentExecution,
    store: ExperimentStore,
    leases: ClientLeases,
    experiments_registry: JobRegistry[Experiment],
) -> None:
    async with leases:
        await _run_until_settled(experiment, execution, store, experiments_registry)


def _settle_unfinished_runs(experiment: Experiment, execution: ExperimentExecution) -> None:
    """Records the judge too, because a resume must score the missing answers with the same one."""
    experiment.judge = _judge_provenance(experiment, execution)
    for case_result in experiment.cases:
        for run in case_result.runs:
            if run.status in UNFINISHED_RUN_STATUSES:
                run.status = RunStatus.CANCELLED


async def _run_until_settled(
    experiment: Experiment,
    execution: ExperimentExecution,
    store: ExperimentStore,
    experiments_registry: JobRegistry[Experiment],
) -> None:
    checkpoint = ExperimentCheckpoint(experiment, store)
    # An unexpected error must still settle the experiment, or it stays RUNNING and blocks eviction.
    final_status = JobStatus.FAILED
    try:
        # Stored before the first checkpoint, so a restart that loses the job still lists it.
        await _save_progress(experiment_snapshot(experiment), {}, store)
        scored_answers = await _run_experiment(experiment, execution, checkpoint)
        if any(answer.evaluation is not None for answer in scored_answers):
            final_status = JobStatus.COMPLETED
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
    except ExperimentStoppedError as stopped:
        _settle_unfinished_runs(experiment, execution)
        experiment.stopped_reason = str(stopped)
        final_status = JobStatus.CANCELLED
        logger.warning(
            "experiment_stopped", experiment_id=experiment.experiment_id, reason=str(stopped)
        )
    except asyncio.CancelledError:
        if experiment.scorecards:
            final_status = JobStatus.COMPLETED
        else:
            _settle_unfinished_runs(experiment, execution)
            # A shutdown cancels too, and that experiment failed: the user did not ask for it.
            if experiments_registry.is_cancel_requested(experiment.experiment_id):
                final_status = JobStatus.CANCELLED
        raise
    finally:
        is_saved = await _save_then_settle(
            experiment,
            store,
            experiments_registry,
            status=final_status,
            finished_at=datetime.now(UTC),
        )
        if not is_saved:
            experiment.status = JobStatus.FAILED
            experiment.error = RESULT_NOT_SAVED_REASON


def _planned_runs(execution: ExperimentExecution) -> list[StrategyRun]:
    return [
        StrategyRun(
            contender_id=contender_execution.contender.contender_id,
            strategy=contender_execution.contender.strategy,
            index_id=contender_execution.contender.index_id,
        )
        for contender_execution in execution.contenders
    ]


def submit_experiment_job(
    experiments_registry: JobRegistry[Experiment],
    request: ExperimentRequest,
    *,
    testset: Testset,
    knowledge_bases_directory: Path,
    execution: ExperimentExecution,
    store: ExperimentStore,
    leases: ClientLeases,
) -> Experiment:
    cases = select_experiment_cases(
        testset,
        knowledge_base_id=request.knowledge_base_id,
        case_ids=request.case_ids,
        knowledge_base_root=knowledge_bases_directory / request.knowledge_base_id,
    )
    contenders = [contender_execution.contender for contender_execution in execution.contenders]
    experiment = Experiment(
        experiment_id=uuid4().hex,
        name=request.name,
        testset_id=testset.testset_id,
        testset_name=testset.name,
        knowledge_base_id=request.knowledge_base_id,
        contenders=contenders,
        provider_selections=execution.provider_selections,
        execution_tuning=execution.execution_tuning,
        baseline_contender_id=request.effective_baseline_contender_id,
        correctness_judge_configured=execution.correctness_judge_configured,
        providers_used=providers_used_by(contenders),
        stores_used=list(execution.stores_used),
        evaluators=list(execution.custom_scoring.evaluators),
        scoring=execution.scoring,
        judge_prompts=list(execution.judge_prompts),
        cases=[
            EvaluationCaseResult(
                case=evaluation_case(testset_case),
                category=testset_case.category,
                runs=_planned_runs(execution),
            )
            for testset_case in cases
        ],
    )
    logger.info(
        "experiment_submitted",
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        testset_id=experiment.testset_id,
        knowledge_base_id=experiment.knowledge_base_id,
        case_count=len(experiment.cases),
        contender_count=len(contenders),
    )
    experiments_registry.track(
        experiment,
        _run_and_record_experiment(
            experiment, execution, store, leases.fork(), experiments_registry
        ),
    )
    return experiment


def _answered_runs(experiment: Experiment) -> list[StrategyRun]:
    return [
        run
        for case_result in experiment.cases
        for run in case_result.runs
        if run.result is not None
    ]


def _ensure_rescorable(
    experiment: Experiment, experiments_registry: JobRegistry[Experiment]
) -> None:
    is_running = experiments_registry.is_running(experiment.experiment_id)
    if is_running or experiment.status not in RESCORABLE_STATUSES:
        raise ExperimentNotRescorableError(
            experiment_id=experiment.experiment_id, reason="it is still running"
        )
    if not _answered_runs(experiment):
        raise ExperimentNotRescorableError(
            experiment_id=experiment.experiment_id, reason="it has no stored answers"
        )


async def _reevaluate_run(
    run_slots: asyncio.Semaphore,
    run: StrategyRun,
    result: RAGResult,
    case: EvaluationCase,
    execution: ExperimentExecution,
    experiment_id: str,
) -> None:
    async with run_slots, execution.connection_gates.hold(execution.scoring_connection_ids):
        run.evaluation = None
        run.evaluation_error = None
        with overridden_call_attempts(execution.execution_tuning.provider_max_attempts):
            try:
                await _evaluate_run(run, result, case, execution, experiment_id)
            except ProviderAccountPausedError:
                raise
            except Exception as error:  # re-score boundary: the failure becomes the rescore reason
                run.evaluation_error = str(error) or type(error).__name__
                logger.exception(
                    "run_reevaluation_failed",
                    experiment_id=experiment_id,
                    contender_id=run.contender_id,
                )


async def _reevaluate_stored_answers(
    experiment: Experiment, execution: ExperimentExecution
) -> None:
    run_slots = asyncio.Semaphore(execution.execution_tuning.max_concurrent_runs)
    try:
        async with asyncio.TaskGroup() as task_group:
            for case_result in experiment.cases:
                for run in case_result.runs:
                    if run.result is not None:
                        task_group.create_task(
                            _reevaluate_run(
                                run_slots,
                                run,
                                run.result,
                                _case_with_category(case_result),
                                execution,
                                experiment.experiment_id,
                            )
                        )
    except ExceptionGroup as failures:
        raise _stop_or_failure(failures) from failures
    for case_result in experiment.cases:
        _add_agreement(case_result.runs)


def _case_with_category(case_result: EvaluationCaseResult) -> EvaluationCase:
    """Experiments saved before cases kept their category hold it on the case result only."""
    if case_result.case.category is not None:
        return case_result.case
    return case_result.case.model_copy(update={"category": case_result.category})


def _rescore_failure(experiment: Experiment, execution: ExperimentExecution) -> str | None:
    answered_runs = _answered_runs(experiment)
    unevaluated_count = sum(run.evaluation is None for run in answered_runs)
    if unevaluated_count:
        return f"{unevaluated_count} stored answers could not be evaluated"
    evaluator_keys = [
        evaluator.as_definition().metric_key for evaluator in execution.custom_scoring.evaluators
    ]
    unscored_count = sum(
        _lacks_a_custom_score(run.evaluation, evaluator_keys)
        for run in answered_runs
        if run.evaluation is not None
    )
    if unscored_count:
        return f"an evaluator failed on {unscored_count} stored answers"
    if (
        execution.evaluator.judge_identity_for(execution.judge_prompts) is None
        or not execution.scoring.judge
    ):
        return _check_failure(answered_runs)
    unjudged_count = sum(
        run.evaluation is not None and run.evaluation.judge_usage is None for run in answered_runs
    )
    if unjudged_count:
        return f"the judge failed on {unjudged_count} stored answers"
    return None


def _check_failure(answered_runs: list[StrategyRun]) -> str | None:
    """With no judge the checks pick the winner, and one that did not run would count as passed."""
    errors = [
        run.evaluation.evaluation_errors[0]
        for run in answered_runs
        if run.evaluation is not None and run.evaluation.evaluation_errors
    ]
    return f"a check failed on {len(errors)} stored answers: {errors[0]}" if errors else None


def _lacks_a_custom_score(evaluation: AnswerEvaluation, evaluator_keys: list[str]) -> bool:
    return any(
        key not in evaluation.custom_metrics or key in evaluation.custom_metric_errors
        for key in evaluator_keys
    )


def _apply_rescore(
    experiment: Experiment, rescored: Experiment, execution: ExperimentExecution
) -> None:
    experiment.cases = rescored.cases
    experiment.scorecards = rescored.scorecards
    experiment.calibration = rescored.calibration
    experiment.judge = rescored.judge
    experiment.evaluators = list(execution.custom_scoring.evaluators)
    experiment.correctness_judge_configured = execution.correctness_judge_configured
    experiment.scoring = execution.scoring
    experiment.judge_prompts = list(execution.judge_prompts)
    experiment.rescored_at = datetime.now(UTC)


async def _rescore_experiment(
    experiment: Experiment,
    finished_status: JobStatus,
    execution: ExperimentExecution,
    store: ExperimentStore,
    leases: ClientLeases,
    experiments_registry: JobRegistry[Experiment],
) -> None:
    async with leases:
        await _rescore_until_settled(
            experiment, finished_status, execution, store, experiments_registry
        )


async def _rescore_until_settled(
    experiment: Experiment,
    finished_status: JobStatus,
    execution: ExperimentExecution,
    store: ExperimentStore,
    experiments_registry: JobRegistry[Experiment],
) -> None:
    rescored = experiment_snapshot(experiment)
    try:
        await _reevaluate_stored_answers(rescored, execution)
        failure = _rescore_failure(rescored, execution)
        if failure is None:
            await run_blocking(BlockingPool.FILES_AND_CPU, _finished_scoring, rescored, execution)
            _apply_rescore(experiment, rescored, execution)
            logger.info("experiment_rescored", experiment_id=experiment.experiment_id)
        else:
            experiment.rescore_error = failure
            logger.error(
                "experiment_rescore_failed",
                experiment_id=experiment.experiment_id,
                reason=failure,
            )
    except ExperimentStoppedError as stopped:
        experiment.rescore_error = str(stopped)
        logger.warning(
            "experiment_rescore_stopped",
            experiment_id=experiment.experiment_id,
            reason=str(stopped),
        )
    except asyncio.CancelledError:
        experiment.rescore_error = RESCORE_CANCELLED_REASON
        raise
    finally:
        is_saved = await _save_then_settle(
            experiment,
            store,
            experiments_registry,
            status=finished_status,
            finished_at=experiment.finished_at,
        )
        if not is_saved:
            experiment.rescore_error = RESULT_NOT_SAVED_REASON
        await run_blocking(BlockingPool.FILES_AND_CPU, execution.tracing.flush)


async def submit_rescore_job(
    experiment: Experiment,
    *,
    evaluators: tuple[StoredEvaluator, ...] | None,
    scoring: ScoringSwitches | None,
    judge_prompts: tuple[JudgePrompt, ...],
    execution_for: ExecutionForSelections,
    connection_gates: ConnectionGates,
    experiments_registry: JobRegistry[Experiment],
    store: ExperimentStore,
    leases: ClientLeases,
) -> Experiment:
    _ensure_rescorable(experiment, experiments_registry)
    with experiments_registry.reserved(experiment.experiment_id):
        execution = plan_rescore_execution(
            experiment,
            await execution_for(experiment.provider_selections, None),
            connection_gates,
            evaluators=tuple(experiment.evaluators) if evaluators is None else evaluators,
            scoring=experiment.scoring if scoring is None else scoring,
            judge_prompts=judge_prompts,
        )
        # A rename can reach the store after the caller loaded this experiment.
        current_name = (
            experiment.name
            if experiments_registry.is_tracked(experiment.experiment_id)
            else (await store.get_outline(experiment.experiment_id)).summary.name
        )
        rescoring = experiment.model_copy(
            update={"name": current_name, "status": JobStatus.RUNNING, "rescore_error": None}
        )
        logger.info("experiment_rescore_submitted", experiment_id=rescoring.experiment_id)
        experiments_registry.track(
            rescoring,
            _rescore_experiment(
                rescoring,
                experiment.status,
                execution,
                store,
                leases.fork(),
                experiments_registry,
            ),
        )
    return rescoring


def ensure_resumable(experiment: Experiment, experiments_registry: JobRegistry[Experiment]) -> None:
    is_running = experiments_registry.is_running(experiment.experiment_id)
    if is_running or experiment.status in UNFINISHED_STATUSES:
        raise ExperimentNotResumableError(
            experiment_id=experiment.experiment_id, reason="it is still running"
        )
    if not any(_is_missing(run) for case_result in experiment.cases for run in case_result.runs):
        raise ExperimentNotResumableError(
            experiment_id=experiment.experiment_id, reason="it has no missing answer"
        )


def submit_resume_job(
    experiment: Experiment,
    *,
    execution: ExperimentExecution,
    experiments_registry: JobRegistry[Experiment],
    store: ExperimentStore,
    leases: ClientLeases,
) -> Experiment:
    """Runs only the missing answers. The scores wait until every contender has them all."""
    resuming = experiment_snapshot(experiment).model_copy(
        update={
            "status": JobStatus.PENDING,
            "stopped_reason": None,
            "error": None,
            "rescore_error": None,
            "finished_at": None,
            "scorecards": [],
            "calibration": None,
        }
    )
    for case_result in resuming.cases:
        for run in case_result.runs:
            if run.status is RunStatus.CANCELLED:
                run.status = RunStatus.PENDING
    logger.info("experiment_resumed", experiment_id=resuming.experiment_id)
    experiments_registry.track(
        resuming,
        _run_and_record_experiment(resuming, execution, store, leases.fork(), experiments_registry),
    )
    return resuming


class _ResultWithoutStages(RAGResult):
    """Leaves the trace and the audit of a stored result unread: nine tenths of its bytes."""

    model_config = ConfigDict(extra="ignore")

    trace: tuple[TraceStep, ...] = Field(default=(), validation_alias="unread_trace")
    audit: tuple[AuditStage, ...] = Field(default=(), validation_alias="unread_audit")


class _RunWithoutStages(StrategyRun):
    result: _ResultWithoutStages | None = None  # pyright: ignore[reportIncompatibleVariableOverride]


def _replace_run_outlines(
    experiment: Experiment, stored_runs: Sequence[StoredRun], run_model: type[StrategyRun]
) -> None:
    for stored_run in stored_runs:
        runs = experiment.cases[stored_run.case_position].runs
        runs[stored_run.run_position] = run_model.model_validate_json(stored_run.payload_json)


def _parsed_experiment(stored: StoredExperiment) -> Experiment:
    """A stored run replaces its outline. An experiment saved before run rows holds them inline."""
    experiment = Experiment.model_validate_json(stored.payload_json)
    _replace_run_outlines(experiment, stored.runs, StrategyRun)
    return experiment


def _interrupted_run_as_failed(run: StrategyRun) -> StrategyRun:
    if run.status not in UNFINISHED_RUN_STATUSES:
        return run
    return run.model_copy(update={"status": RunStatus.FAILED, "error": INTERRUPTED_RUN_ERROR})


def _interrupted_experiment_as_failed(experiment: Experiment) -> Experiment:
    if experiment.status not in UNFINISHED_STATUSES:
        return experiment
    return experiment.model_copy(
        update={
            "status": JobStatus.FAILED,
            "cases": [
                case_result.model_copy(
                    update={"runs": [_interrupted_run_as_failed(run) for run in case_result.runs]}
                )
                for case_result in experiment.cases
            ],
        }
    )


def _interrupted_summary_as_failed(summary: ExperimentSummary) -> ExperimentSummary:
    if summary.status not in UNFINISHED_STATUSES:
        return summary
    return summary.model_copy(update={"status": JobStatus.FAILED.value})


async def load_experiment(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        return await _opened_experiment(await store.get(experiment_id))


async def load_experiment_to_read(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    """The experiment for a screen or a report. Never save it: a stored one has no stages."""
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        outline_record = await store.get_outline(experiment_id)
    try:
        experiment = await run_blocking(
            BlockingPool.FILES_AND_CPU, _parsed_experiment, outline_record
        )
        async with aclosing(store.iter_run_pages(experiment_id)) as run_pages:
            async for stored_runs in run_pages:
                await run_blocking(
                    BlockingPool.FILES_AND_CPU,
                    _replace_run_outlines,
                    experiment,
                    stored_runs,
                    _RunWithoutStages,
                )
    except ValidationError as error:
        raise UnreadableExperimentError(experiment_id=experiment_id) from error
    return _interrupted_experiment_as_failed(experiment)


async def load_experiment_outline(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    """The scorecards and the setup, without the answers. Never save it."""
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        return await _opened_experiment(await store.get_outline(experiment_id))


async def load_experiment_to_audit(
    experiments_registry: JobRegistry[Experiment],
    store: ExperimentStore,
    experiment_id: str,
    *,
    case_id: str,
    contender_id: str,
) -> Experiment:
    """The experiment with the stages of one answer. Never save it: the others are outlines."""
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        outline_record = await store.get_outline(experiment_id)
    outline = await _opened_experiment(outline_record)
    positions = next(
        (
            RunKey(case_position, run_position)
            for case_position, case_result in enumerate(outline.cases)
            if case_result.case.case_id == case_id
            for run_position, run in enumerate(case_result.runs)
            if run.contender_id == contender_id
        ),
        None,
    )
    if positions is None:
        return outline
    stored_run = await store.get_run(
        experiment_id,
        case_position=positions.case_position,
        run_position=positions.run_position,
    )
    if stored_run is None:
        return outline
    return await _opened_experiment(outline_record.model_copy(update={"runs": (stored_run,)}))


async def _opened_experiment(stored: StoredExperiment) -> Experiment:
    try:
        parsed_experiment = await run_blocking(
            BlockingPool.FILES_AND_CPU, _parsed_experiment, stored
        )
    except ValidationError as error:
        raise UnreadableExperimentError(experiment_id=stored.summary.experiment_id) from error
    return _interrupted_experiment_as_failed(parsed_experiment)


async def list_experiment_summaries(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, limit: int
) -> list[ExperimentSummary]:
    # A job that ends during the read leaves the registry, and its older row still says running.
    tracked_before_the_read = experiments_registry.tracked_jobs()
    summaries_by_id = {
        summary.experiment_id: _interrupted_summary_as_failed(summary)
        for summary in await store.list_summaries(limit)
    }
    for tracked_experiment in (*tracked_before_the_read, *experiments_registry.tracked_jobs()):
        summaries_by_id[tracked_experiment.experiment_id] = experiment_summary(tracked_experiment)
    newest_first = sorted(summaries_by_id.values(), key=attrgetter("created_at"), reverse=True)
    return newest_first[:limit]


async def cancel_experiment(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    experiment = await load_experiment(experiments_registry, store, experiment_id)
    if not await experiments_registry.cancel(experiment_id):
        raise ExperimentNotRunningError(experiment_id=experiment_id)
    logger.info("experiment_cancelled", experiment_id=experiment_id, status=experiment.status)
    return experiment


async def delete_experiment(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> None:
    if experiments_registry.is_running(experiment_id):
        raise ExperimentStillRunningError(experiment_id=experiment_id)
    with experiments_registry.reserved(experiment_id):
        await store.delete(experiment_id)
        experiments_registry.forget(experiment_id)
    logger.info("experiment_deleted", experiment_id=experiment_id)


async def rename_experiment(
    experiments_registry: JobRegistry[Experiment],
    store: ExperimentStore,
    experiment_id: str,
    name: str,
) -> Experiment:
    # The request that reserved it already read the old name and will save it.
    if experiments_registry.is_reserved(experiment_id):
        raise ExperimentStillRunningError(experiment_id=experiment_id)
    is_saved_by_its_job = experiments_registry.is_running(
        experiment_id
    ) and experiments_registry.is_tracked(experiment_id)
    if is_saved_by_its_job:
        experiment = experiments_registry.get(experiment_id)
        previous_name = experiment.name
        experiment.name = name
    else:
        # Reserved before the read, or a delete during it would be undone by the save.
        with experiments_registry.reserved(experiment_id):
            experiment = await load_experiment(experiments_registry, store, experiment_id)
            previous_name = experiment.name
            experiment.name = name
            await store.save(
                await run_blocking(BlockingPool.FILES_AND_CPU, stored_experiment, experiment)
            )
    logger.info(
        "experiment_renamed",
        experiment_id=experiment_id,
        previous_name=previous_name,
        name=name,
    )
    return experiment


def _metric_deltas(
    comparison_scorecard: StrategyScorecard, baseline_scorecard: StrategyScorecard
) -> dict[ScorecardMetric, float]:
    baseline_metrics = baseline_scorecard.metrics
    return {
        metric: metric_summary.mean - baseline_metrics[metric].mean
        for metric, metric_summary in comparison_scorecard.metrics.items()
        if metric in baseline_metrics
    }


def _judge_changed(
    baseline_judge: JudgeProvenance | None, comparison_judge: JudgeProvenance | None
) -> bool:
    if baseline_judge is None and comparison_judge is None:
        return False
    if baseline_judge is None or comparison_judge is None:
        return True
    return (baseline_judge.model, baseline_judge.prompt_version) != (
        comparison_judge.model,
        comparison_judge.prompt_version,
    )


def build_experiment_comparison(
    baseline: Experiment, comparison: Experiment
) -> ExperimentComparison:
    baseline_scorecards = {scorecard.contender_id: scorecard for scorecard in baseline.scorecards}
    comparison_contenders = {
        contender.contender_id: contender for contender in comparison.contenders
    }
    scorecard_differences: list[ScorecardDifference] = []
    for comparison_scorecard in comparison.scorecards:
        comparison_contender = comparison_contenders.get(comparison_scorecard.contender_id)
        if comparison_contender is None:
            continue
        baseline_contender = matching_baseline_contender(comparison_contender, baseline.contenders)
        if baseline_contender is None:
            continue
        baseline_scorecard = baseline_scorecards.get(baseline_contender.contender_id)
        if baseline_scorecard is None:
            continue
        scorecard_differences.append(
            ScorecardDifference(
                contender_id=comparison_scorecard.contender_id,
                baseline_contender_id=baseline_contender.contender_id,
                strategy=comparison_scorecard.strategy,
                index_id=comparison_scorecard.index_id,
                metric_deltas=_metric_deltas(comparison_scorecard, baseline_scorecard),
                configuration_changed=not runs_the_same_configuration(
                    comparison_contender, baseline_contender
                ),
                cost_is_estimated=(
                    comparison_scorecard.cost_is_estimated or baseline_scorecard.cost_is_estimated
                ),
            )
        )
    return ExperimentComparison(
        baseline=experiment_summary(baseline),
        comparison=experiment_summary(comparison),
        scorecard_differences=scorecard_differences,
        judge_changed=(
            baseline.scoring != comparison.scoring
            or _judge_changed(baseline.judge, comparison.judge)
        ),
    )
