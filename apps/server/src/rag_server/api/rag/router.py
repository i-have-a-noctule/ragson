from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.strategies.errors import StrategyUnavailableError, UnknownStrategyError
from rag_sdk.strategies.schemas import RAGResult, StrategyParameterCatalog
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.base import VectorStore
from rag_server.api.dependencies import (
    CONFLICTING_EXECUTION_ERRORS,
    UPSTREAM_PROVIDER_ERRORS,
    ensure_knowledge_bases_ready_or_http,
    ensure_strategies_available_or_http,
)
from rag_server.api.rag.dependencies import (
    get_batch_job_execution,
    get_execution_components,
    get_execution_evaluator,
)
from rag_server.api.rag.schemas import ExecuteQueryRequest
from rag_server.application.execution.service import describe_strategy_parameters, execute_query
from rag_server.application.infrastructure.resolution import InfrastructureResolver
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.post_execution import score_and_record_single_execution
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import (
    BatchExecution,
    BatchJob,
    BatchJobSnapshot,
    BatchRequest,
    BatchSubmission,
)
from rag_server.application.jobs.service import submit_batch_job
from rag_server.application.strategies.factory import StrategyFactory
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.composition import (
    get_execution_history,
    get_infrastructure_resolver,
    get_job_registry,
    get_settings,
    get_strategy_factory,
    get_tracing,
    get_vector_store,
)
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore

router = APIRouter(prefix="/rag", tags=["rag"])

BATCH_STATUS_URL_TEMPLATE = "/rag/batch/{job_id}"


@router.get("/strategies/parameters", response_model=list[StrategyParameterCatalog])
def get_strategy_parameters(
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> list[StrategyParameterCatalog]:
    return describe_strategy_parameters(
        satisfied_requirements=resolver.satisfied_strategy_requirements()
    )


@router.post("/execute", response_model=RAGResult)
def execute_rag(
    request: ExecuteQueryRequest,
    background_tasks: BackgroundTasks,
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    components: StrategyComponents = Depends(get_execution_components),
    evaluator: AnswerEvaluator = Depends(get_execution_evaluator),
    strategy_factory: StrategyFactory = Depends(get_strategy_factory),
    tracing: TracingRuntime = Depends(get_tracing),
    history: ExecutionHistoryStore = Depends(get_execution_history),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> RAGResult:
    query = request.rag_query
    ensure_strategies_available_or_http([query.strategy], resolver)
    ensure_knowledge_bases_ready_or_http(
        query.knowledge_base_ids,
        settings,
        vector_store,
        components.embedding_model.model_name,
        [query.index_id],
    )
    try:
        result = execute_query(
            query,
            strategy=strategy_factory.build(query, components),
            provenance=components.provenance,
            tracing=tracing,
        )
    except UnknownStrategyError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"unknown strategy: {query.strategy}"
        ) from error
    except (*CONFLICTING_EXECUTION_ERRORS, StrategyUnavailableError) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UPSTREAM_PROVIDER_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error)) from error
    background_tasks.add_task(score_and_record_single_execution, result, evaluator, history)
    return result


@router.post("/batch", status_code=status.HTTP_202_ACCEPTED, response_model=BatchSubmission)
async def submit_batch(
    request: BatchRequest,
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    execution: BatchExecution = Depends(get_batch_job_execution),
    job_registry: JobRegistry[BatchJob] = Depends(get_job_registry),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> BatchSubmission:
    ensure_strategies_available_or_http(request.strategies, resolver)
    ensure_knowledge_bases_ready_or_http(
        request.knowledge_base_ids,
        settings,
        vector_store,
        execution.components.embedding_model.model_name,
        request.index_ids,
    )
    job = submit_batch_job(job_registry, request, execution)
    return BatchSubmission(
        job_id=job.job_id,
        status=job.status,
        total=len(job.runs),
        status_url=BATCH_STATUS_URL_TEMPLATE.format(job_id=job.job_id),
    )


@router.get("/batch/{job_id}", response_model=BatchJobSnapshot)
def get_batch_job(
    job_id: str, job_registry: JobRegistry[BatchJob] = Depends(get_job_registry)
) -> BatchJobSnapshot:
    try:
        job = job_registry.get(job_id)
    except UnknownJobError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    return BatchJobSnapshot.model_validate(job)
