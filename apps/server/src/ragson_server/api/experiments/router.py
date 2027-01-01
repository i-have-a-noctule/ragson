import asyncio
from operator import itemgetter

from fastapi import APIRouter, Body, Depends, Query, Response, status

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.dependencies import (
    ensure_entity_graph_ready_or_http,
    ensure_knowledge_base_files_ready_or_http,
    ensure_knowledge_bases_ready_or_http,
    ensure_query_enrichment_possible_or_http,
    ensure_rescore_selectable_or_http,
    ensure_strategy_available_or_http,
)
from ragson_server.api.evaluators.dependencies import get_evaluator_library, get_judge_prompts
from ragson_server.api.experiments.dependencies import (
    experiment_errors_to_http,
    get_execution_for_selections,
    get_experiment_execution,
    planning_errors_to_http,
)
from ragson_server.api.experiments.schemas import (
    EXPERIMENT_STATUS_URL_TEMPLATE,
    ExecutionDefaults,
    ExperimentBatchDeleteRequest,
    ExperimentRename,
    ExperimentSubmission,
    RescoreRequest,
)
from ragson_server.api.schemas import BatchDeleteResult
from ragson_server.api.testsets.dependencies import get_testset_service
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.evaluators.service import EvaluatorLibraryService
from ragson_server.application.experiment_reports.schemas import (
    DuelReport,
    ExperimentReport,
    TieBreak,
)
from ragson_server.application.experiment_reports.service import (
    build_duel_report,
    build_experiment_report,
)
from ragson_server.application.jobs.audit import run_audit, without_stages
from ragson_server.application.jobs.contenders import (
    contender_name,
    ensure_tool_calling,
    plan_resume_execution,
    uses_index,
)
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import (
    ContenderExecution,
    ExecutionForSelections,
    Experiment,
    ExperimentComparison,
    ExperimentExecution,
    ExperimentRequest,
    RunAudit,
)
from ragson_server.application.jobs.service import (
    build_experiment_comparison,
    cancel_experiment,
    delete_experiment,
    ensure_resumable,
    experiment_snapshot,
    list_experiment_summaries,
    load_experiment,
    load_experiment_outline,
    load_experiment_to_audit,
    load_experiment_to_read,
    rename_experiment,
    submit_experiment_job,
    submit_rescore_job,
    submit_resume_job,
)
from ragson_server.application.judge_prompts.service import JudgePromptService
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.application.testsets.service import TestsetService
from ragson_server.composition import (
    get_client_leases,
    get_connection_gates,
    get_entity_graphs,
    get_experiment_store,
    get_experiments_registry,
    get_model_call_settings_service,
    get_settings,
)
from ragson_server.config import MAXIMUM_CONCURRENT_RUNS, MAXIMUM_PROVIDER_ATTEMPTS, Settings
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.schemas import ExperimentSummary
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/experiments", tags=["experiments"])
logger = get_logger(__name__)

DEFAULT_EXPERIMENT_PAGE_SIZE = 50
MAXIMUM_EXPERIMENT_PAGE_SIZE = 200


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=ExperimentSubmission)
async def submit_experiment(
    request: ExperimentRequest,
    settings: Settings = Depends(get_settings),
    execution: ExperimentExecution = Depends(get_experiment_execution),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    testsets: TestsetService = Depends(get_testset_service),
    store: ExperimentStore = Depends(get_experiment_store),
    leases: ClientLeases = Depends(get_client_leases),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> ExperimentSubmission:
    await _ensure_contenders_ready(execution, request.knowledge_base_id, settings, entity_graphs)
    with experiment_errors_to_http():
        testset = await testsets.get_testset(request.testset_id)
        experiment = submit_experiment_job(
            experiments_registry,
            request,
            testset=testset,
            knowledge_bases_directory=settings.knowledge_bases_directory,
            execution=execution,
            store=store,
            leases=leases,
        )
    return _submission(experiment)


async def _ensure_contenders_ready(
    execution: ExperimentExecution,
    knowledge_base_id: str,
    settings: Settings,
    entity_graphs: EntityGraphs,
) -> None:
    for contender_execution in execution.contenders:
        ensure_strategy_available_or_http(
            contender_execution.contender.strategy,
            contender_execution.contender.parameters,
            contender_execution.components,
        )
    with experiment_errors_to_http():
        ensure_tool_calling(
            contender_execution.contender for contender_execution in execution.contenders
        )
    for contender_execution in execution.contenders:
        ensure_query_enrichment_possible_or_http(
            contender_execution.contender.strategy,
            contender_execution.contender.query_enrichment,
            contender_execution.components,
        )
    required_indexes = {
        (
            contender_execution.components.embedding_model.model_name,
            contender_execution.contender.index_id,
            contender_execution.components.vector_store_connection_id,
        ): contender_execution
        for contender_execution in execution.contenders
        if uses_index(contender_execution.contender.strategy)
    }
    if any(not uses_index(planned.contender.strategy) for planned in execution.contenders):
        await ensure_knowledge_base_files_ready_or_http([knowledge_base_id], settings)
    readiness_checks = [
        ensure_knowledge_bases_ready_or_http(
            [knowledge_base_id],
            settings,
            contender_execution.components.vector_store,
            contender_execution.components.lexical_store,
            embedding_model_name,
            [index_id],
            vector_store_connection_id=contender_execution.components.vector_store_connection_id,
            vector_store_name=_vector_store_name_of(contender_execution),
        )
        for (embedding_model_name, index_id, _), contender_execution in sorted(
            required_indexes.items(), key=itemgetter(0)
        )
    ]
    # The first failure in index order, not the first to finish, so the message never varies.
    for readiness in await asyncio.gather(*readiness_checks, return_exceptions=True):
        if isinstance(readiness, BaseException):
            raise readiness
    for contender_execution in execution.contenders:
        contender = contender_execution.contender
        await ensure_rescore_selectable_or_http(
            contender.strategy,
            contender.parameters,
            contender_execution.components,
            [knowledge_base_id],
            contender.index_id,
            contender_name=contender_name(contender),
        )
        await ensure_entity_graph_ready_or_http(
            contender.strategy,
            contender_execution.components,
            [knowledge_base_id],
            contender.index_id,
            entity_graphs,
            contender_name=contender_name(contender),
        )


def _vector_store_name_of(contender_execution: ContenderExecution) -> str | None:
    vector_store = contender_execution.contender.vector_store
    return (
        vector_store.display_name
        if vector_store
        else contender_execution.contender.vector_store_connection_id
    )


async def _experiment_response(experiment: Experiment) -> Response:
    """A large experiment takes a tenth of a second to validate and write, so a pool does it."""
    payload = await run_blocking(BlockingPool.FILES_AND_CPU, experiment.model_dump_json)
    return Response(content=payload, media_type="application/json")


def _submission(experiment: Experiment) -> ExperimentSubmission:
    return ExperimentSubmission(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        status=experiment.status,
        status_url=EXPERIMENT_STATUS_URL_TEMPLATE.format(experiment_id=experiment.experiment_id),
    )


@router.get("", response_model=list[ExperimentSummary])
async def list_experiments(
    limit: int = Query(default=DEFAULT_EXPERIMENT_PAGE_SIZE, ge=1, le=MAXIMUM_EXPERIMENT_PAGE_SIZE),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> list[ExperimentSummary]:
    with experiment_errors_to_http():
        return await list_experiment_summaries(experiments_registry, store, limit)


@router.get("/execution-defaults", response_model=ExecutionDefaults)
def get_execution_defaults(
    settings: Settings = Depends(get_settings),
    call_settings: ModelCallSettingsService = Depends(get_model_call_settings_service),
) -> ExecutionDefaults:
    return ExecutionDefaults(
        max_concurrent_runs=settings.evaluation_max_concurrent_runs,
        maximum_concurrent_runs=MAXIMUM_CONCURRENT_RUNS,
        provider_max_attempts=call_settings.attempts_per_call(),
        maximum_provider_max_attempts=MAXIMUM_PROVIDER_ATTEMPTS,
    )


@router.post("/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_experiments(
    request: ExperimentBatchDeleteRequest,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for experiment_id in request.experiment_ids:
        with batch.deleting(experiment_id), experiment_errors_to_http():
            await delete_experiment(experiments_registry, store, experiment_id)
    result = batch.result()
    logger.info(
        "experiments_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/{experiment_id}", response_model=Experiment)
async def get_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> Response:
    with experiment_errors_to_http():
        experiment = await load_experiment_to_read(experiments_registry, store, experiment_id)
    return await _experiment_response(without_stages(experiment))


@router.patch("/{experiment_id}", response_model=Experiment)
async def update_experiment(
    experiment_id: str,
    rename: ExperimentRename,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> Response:
    with experiment_errors_to_http():
        renamed = await rename_experiment(experiments_registry, store, experiment_id, rename.name)
    return await _experiment_response(experiment_snapshot(renamed))


@router.delete("/{experiment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> Response:
    with experiment_errors_to_http():
        await delete_experiment(experiments_registry, store, experiment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{experiment_id}/comparison", response_model=ExperimentComparison)
async def compare_experiment(
    experiment_id: str,
    baseline_experiment_id: str = Query(min_length=1),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> ExperimentComparison:
    with experiment_errors_to_http():
        comparison = await load_experiment_outline(experiments_registry, store, experiment_id)
        baseline = await load_experiment_outline(
            experiments_registry, store, baseline_experiment_id
        )
    return build_experiment_comparison(baseline, comparison)


@router.post(
    "/{experiment_id}/rescore",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ExperimentSubmission,
)
async def rescore_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
    execution_for: ExecutionForSelections = Depends(get_execution_for_selections),
    connection_gates: ConnectionGates = Depends(get_connection_gates),
    leases: ClientLeases = Depends(get_client_leases),
    evaluator_library: EvaluatorLibraryService = Depends(get_evaluator_library),
    judge_prompts: JudgePromptService = Depends(get_judge_prompts),
    rescore: RescoreRequest | None = Body(default=None),
) -> ExperimentSubmission:
    with experiment_errors_to_http():
        experiment = await load_experiment(experiments_registry, store, experiment_id)
    with planning_errors_to_http():
        evaluators = (
            None
            if rescore is None or rescore.evaluators is None
            else await evaluator_library.resolve(rescore.evaluators, kept=experiment.evaluators)
        )
    edited_judge_prompts = await judge_prompts.edited()
    with experiment_errors_to_http():
        rescoring = await submit_rescore_job(
            experiment,
            evaluators=evaluators,
            scoring=None if rescore is None else rescore.scoring,
            judge_prompts=edited_judge_prompts,
            execution_for=execution_for,
            connection_gates=connection_gates,
            experiments_registry=experiments_registry,
            store=store,
            leases=leases,
        )
    return _submission(rescoring)


@router.post(
    "/{experiment_id}/resume",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ExperimentSubmission,
)
async def resume_experiment(
    experiment_id: str,
    settings: Settings = Depends(get_settings),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
    execution_for: ExecutionForSelections = Depends(get_execution_for_selections),
    connection_gates: ConnectionGates = Depends(get_connection_gates),
    leases: ClientLeases = Depends(get_client_leases),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> ExperimentSubmission:
    with experiment_errors_to_http():
        experiment = await load_experiment(experiments_registry, store, experiment_id)
        ensure_resumable(experiment, experiments_registry)
        with experiments_registry.reserved(experiment_id):
            execution = await plan_resume_execution(experiment, execution_for, connection_gates)
            await _ensure_contenders_ready(
                execution, experiment.knowledge_base_id, settings, entity_graphs
            )
            resuming = submit_resume_job(
                experiment,
                execution=execution,
                experiments_registry=experiments_registry,
                store=store,
                leases=leases,
            )
    return _submission(resuming)


@router.post("/{experiment_id}/cancel", response_model=ExperimentSubmission)
async def cancel_running_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> ExperimentSubmission:
    with experiment_errors_to_http():
        return _submission(await cancel_experiment(experiments_registry, store, experiment_id))


@router.get("/{experiment_id}/report", response_model=ExperimentReport)
async def get_experiment_report(
    experiment_id: str,
    tie_break: TieBreak = TieBreak.LATENCY,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> ExperimentReport:
    with experiment_errors_to_http():
        experiment = await load_experiment_to_read(experiments_registry, store, experiment_id)
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, build_experiment_report, experiment, tie_break=tie_break
        )


@router.get("/{experiment_id}/duel", response_model=DuelReport)
async def get_experiment_duel(
    experiment_id: str,
    first_contender_id: str = Query(min_length=1),
    second_contender_id: str = Query(min_length=1),
    tie_break: TieBreak = TieBreak.LATENCY,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> DuelReport:
    with experiment_errors_to_http():
        experiment = await load_experiment_to_read(experiments_registry, store, experiment_id)
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            build_duel_report,
            experiment,
            first_contender_id=first_contender_id,
            second_contender_id=second_contender_id,
            tie_break=tie_break,
        )


@router.get("/{experiment_id}/cases/{case_id}/runs/{contender_id}/audit", response_model=RunAudit)
async def get_run_audit(
    experiment_id: str,
    case_id: str,
    contender_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> RunAudit:
    with experiment_errors_to_http():
        experiment = await load_experiment_to_audit(
            experiments_registry,
            store,
            experiment_id,
            case_id=case_id,
            contender_id=contender_id,
        )
        return run_audit(experiment, case_id, contender_id)
