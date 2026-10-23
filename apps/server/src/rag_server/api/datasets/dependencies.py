from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_sdk.tracing.base import TracingRuntime
from rag_server.api.dependencies import provider_selection_errors_to_http
from rag_server.application.dataset_generation.errors import (
    DatasetGenerationTooLargeError,
    UnknownDatasetGenerationError,
)
from rag_server.application.dataset_generation.schemas import DatasetGeneration
from rag_server.application.dataset_generation.service import DatasetGenerationService
from rag_server.application.datasets.errors import DatasetCaseLimitError
from rag_server.application.datasets.service import DatasetService
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.providers.factory import ProviderFactory
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.composition import (
    get_app_database,
    get_dataset_generations_registry,
    get_knowledge_base_loader,
    get_provider_factory,
    get_provider_selection_resolver,
    get_settings,
    get_tracing,
)
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import AppDatabase
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownDatasetCaseError,
    UnknownDatasetError,
)
from rag_server.infrastructure.datasets.errors import DatasetFileFormatError
from rag_server.logging_config import get_logger

NOT_FOUND_ERRORS = (UnknownDatasetError, UnknownDatasetCaseError)
CONFLICT_ERRORS = (DatasetCaseLimitError,)
UNPROCESSABLE_ERRORS = (UnknownKnowledgeBaseError, DatasetFileFormatError)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)
GENERATION_NOT_FOUND_ERRORS = (UnknownKnowledgeBaseError, UnknownDatasetGenerationError)
GENERATION_UNPROCESSABLE_ERRORS = (DatasetGenerationTooLargeError,)

logger = get_logger(__name__)


def get_dataset_service(
    app_database: AppDatabase = Depends(get_app_database),
    settings: Settings = Depends(get_settings),
) -> DatasetService:
    return DatasetService(
        store=app_database.datasets, knowledge_bases_directory=settings.knowledge_bases_directory
    )


def get_dataset_generation_service(
    registry: JobRegistry[DatasetGeneration] = Depends(get_dataset_generations_registry),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    factory: ProviderFactory = Depends(get_provider_factory),
    datasets: DatasetService = Depends(get_dataset_service),
    loader: KnowledgeBaseLoader = Depends(get_knowledge_base_loader),
    settings: Settings = Depends(get_settings),
    tracing: TracingRuntime = Depends(get_tracing),
) -> DatasetGenerationService:
    return DatasetGenerationService(
        registry=registry,
        resolver=resolver,
        factory=factory,
        datasets=datasets,
        loader=loader,
        settings=settings,
        tracing=tracing,
    )


@contextmanager
def dataset_generation_errors_to_http() -> Generator[None, None, None]:
    try:
        with provider_selection_errors_to_http():
            yield
    except GENERATION_NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except GENERATION_UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error


@contextmanager
def dataset_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("dataset_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
