from fastapi import APIRouter, Depends, HTTPException, Query, status

from rag_sdk.vector_stores.base import VectorStore
from rag_server.api.dependencies import (
    ensure_knowledge_bases_ready_or_http,
    ensure_strategies_available_or_http,
)
from rag_server.api.experiments.dependencies import get_experiment_execution
from rag_server.api.experiments.schemas import (
    EXPERIMENT_STATUS_URL_TEMPLATE,
    ExperimentSubmission,
)
from rag_server.application.evaluation.errors import UnknownEvaluationCaseError
from rag_server.application.evaluation.service import select_cases
from rag_server.application.infrastructure.resolution import InfrastructureResolver
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import (
    BatchExecution,
    Experiment,
    ExperimentComparison,
    ExperimentRequest,
)
from rag_server.application.jobs.service import (
    build_experiment_comparison,
    submit_experiment_job,
)
from rag_server.composition import (
    get_app_database,
    get_experiment_store,
    get_experiments_registry,
    get_infrastructure_resolver,
    get_settings,
    get_vector_store,
)
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import AppDatabase, ExperimentStore
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownEvaluationDatasetError,
    UnknownExperimentError,
)
from rag_server.infrastructure.app_database.schemas import ExperimentSummary

router = APIRouter(prefix="/experiments", tags=["experiments"])

DEFAULT_EXPERIMENT_PAGE_SIZE = 50


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=ExperimentSubmission)
async def submit_experiment(
    request: ExperimentRequest,
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    execution: BatchExecution = Depends(get_experiment_execution),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    app_database: AppDatabase = Depends(get_app_database),
    store: ExperimentStore = Depends(get_experiment_store),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> ExperimentSubmission:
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
    experiment = submit_experiment_job(
        experiments_registry, request, dataset, cases, execution, store
    )
    return ExperimentSubmission(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        status=experiment.status,
        status_url=EXPERIMENT_STATUS_URL_TEMPLATE.format(experiment_id=experiment.experiment_id),
    )


@router.get("", response_model=list[ExperimentSummary])
def list_experiments(
    limit: int = Query(default=DEFAULT_EXPERIMENT_PAGE_SIZE, ge=1, le=200),
    store: ExperimentStore = Depends(get_experiment_store),
) -> list[ExperimentSummary]:
    try:
        return list(store.list_summaries(limit))
    except AppDatabaseOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


def _experiment_or_http(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment],
    store: ExperimentStore,
) -> Experiment:
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        pass
    try:
        stored = store.get(experiment_id)
    except UnknownExperimentError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except AppDatabaseOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    return Experiment.model_validate_json(stored.payload_json)


@router.get("/{experiment_id}", response_model=Experiment)
def get_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> Experiment:
    return _experiment_or_http(experiment_id, experiments_registry, store)


@router.get("/{experiment_id}/comparison", response_model=ExperimentComparison)
def compare_experiment(
    experiment_id: str,
    baseline_experiment_id: str = Query(min_length=1),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> ExperimentComparison:
    comparison = _experiment_or_http(experiment_id, experiments_registry, store)
    baseline = _experiment_or_http(baseline_experiment_id, experiments_registry, store)
    return build_experiment_comparison(baseline, comparison)
