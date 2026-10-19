from fastapi import APIRouter, Depends, HTTPException, status

from rag_sdk.vector_stores.base import VectorStore
from rag_server.api.dependencies import (
    ensure_knowledge_bases_ready_or_http,
    ensure_strategies_available_or_http,
)
from rag_server.api.evaluations.dependencies import get_evaluation_execution
from rag_server.application.evaluation.errors import UnknownEvaluationCaseError
from rag_server.application.evaluation.service import select_cases
from rag_server.application.infrastructure.resolution import InfrastructureResolver
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import (
    BatchExecution,
    BatchSubmission,
    EvaluationJob,
    EvaluationRequest,
)
from rag_server.application.jobs.service import submit_evaluation_job
from rag_server.composition import (
    get_app_database,
    get_evaluation_registry,
    get_infrastructure_resolver,
    get_settings,
    get_vector_store,
)
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import AppDatabase
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownEvaluationDatasetError,
)

router = APIRouter(prefix="/evaluations", tags=["evaluations"])

EVALUATION_STATUS_URL_TEMPLATE = "/evaluations/{job_id}"


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=BatchSubmission)
async def submit_evaluation(
    request: EvaluationRequest,
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    execution: BatchExecution = Depends(get_evaluation_execution),
    evaluation_registry: JobRegistry[EvaluationJob] = Depends(get_evaluation_registry),
    app_database: AppDatabase = Depends(get_app_database),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> BatchSubmission:
    ensure_strategies_available_or_http(request.strategies, resolver)
    try:
        dataset = app_database.datasets.get(request.dataset_id)
        cases = select_cases(dataset, request.case_ids)
    except UnknownEvaluationDatasetError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except UnknownEvaluationCaseError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error
    except AppDatabaseOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    ensure_knowledge_bases_ready_or_http(
        request.knowledge_base_ids or [dataset.knowledge_base_id],
        settings,
        vector_store,
        execution.components.embedding_model.model_name,
        request.index_ids,
    )
    job = submit_evaluation_job(evaluation_registry, request, dataset, cases, execution)
    return BatchSubmission(
        job_id=job.job_id,
        status=job.status,
        total=sum(len(case_result.runs) for case_result in job.cases),
        status_url=EVALUATION_STATUS_URL_TEMPLATE.format(job_id=job.job_id),
    )


@router.get("/{job_id}", response_model=EvaluationJob)
def get_evaluation_job(
    job_id: str,
    evaluation_registry: JobRegistry[EvaluationJob] = Depends(get_evaluation_registry),
) -> EvaluationJob:
    try:
        return evaluation_registry.get(job_id)
    except UnknownJobError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
