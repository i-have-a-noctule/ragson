from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.api.dependencies import provider_selection_errors_to_http
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.testset_generation.errors import (
    TestsetGenerationNotRunningError,
    TestsetGenerationTooLargeError,
    UnknownTestsetGenerationError,
)
from ragson_server.application.testset_generation.events import GenerationEvents
from ragson_server.application.testset_generation.schemas import TestsetGeneration
from ragson_server.application.testset_generation.service import TestsetGenerationService
from ragson_server.application.testsets.errors import TestsetCaseLimitError
from ragson_server.application.testsets.service import TestsetService
from ragson_server.composition import (
    get_app_database,
    get_app_database_opener,
    get_client_leases,
    get_connection_gates,
    get_knowledge_base_loader,
    get_pdf_pages,
    get_provider_factory,
    get_provider_selection_resolver,
    get_settings,
    get_testset_generations_registry,
    get_tracing,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabase, AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownTestsetCaseError,
    UnknownTestsetError,
)
from ragson_server.infrastructure.testsets.errors import TestsetFileFormatError
from ragson_server.logging_config import get_logger

NOT_FOUND_ERRORS = (UnknownTestsetError, UnknownTestsetCaseError)
CONFLICT_ERRORS = (TestsetCaseLimitError,)
UNPROCESSABLE_ERRORS = (UnknownKnowledgeBaseError, TestsetFileFormatError)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)
GENERATION_NOT_FOUND_ERRORS = (UnknownKnowledgeBaseError, UnknownTestsetGenerationError)
GENERATION_UNPROCESSABLE_ERRORS = (TestsetGenerationTooLargeError,)
GENERATION_CONFLICT_ERRORS = (TestsetGenerationNotRunningError,)
INCOMPLETE_MODEL_SELECTION_DETAIL = "send both connection_id and model, or neither"

logger = get_logger(__name__)


def get_testset_service(
    app_database: AppDatabase = Depends(get_app_database),
    settings: Settings = Depends(get_settings),
) -> TestsetService:
    return TestsetService(
        store=app_database.testsets, knowledge_bases_directory=settings.knowledge_bases_directory
    )


def get_testset_generation_service(
    registry: JobRegistry[TestsetGeneration] = Depends(get_testset_generations_registry),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    factory: ProviderFactory = Depends(get_provider_factory),
    testsets: TestsetService = Depends(get_testset_service),
    leases: ClientLeases = Depends(get_client_leases),
    loader: KnowledgeBaseLoader = Depends(get_knowledge_base_loader),
    settings: Settings = Depends(get_settings),
    tracing: TracingRuntime = Depends(get_tracing),
    open_app_database: AppDatabaseOpener = Depends(get_app_database_opener),
    connection_gates: ConnectionGates = Depends(get_connection_gates),
    pdf_pages: PdfPages = Depends(get_pdf_pages),
) -> TestsetGenerationService:
    return TestsetGenerationService(
        registry=registry,
        resolver=resolver,
        factory=factory,
        testsets=testsets,
        leases=leases,
        loader=loader,
        settings=settings,
        tracing=tracing,
        open_app_database=open_app_database,
        connection_gates=connection_gates,
        pdf_pages=pdf_pages,
    )


def requested_generation_model(
    connection_id: str | None = None, model: str | None = None
) -> ProviderSelection | None:
    """None asks for the default language model."""
    if connection_id is None and model is None:
        return None
    if not connection_id or not model:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=INCOMPLETE_MODEL_SELECTION_DETAIL,
        )
    return ProviderSelection(connection_id=connection_id, model=model)


def get_testset_generation_events(
    generation_id: str,
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> GenerationEvents:
    # Resolved here: an error raised after the stream starts can no longer change its status.
    with testset_generation_errors_to_http():
        return generations.events_of(generation_id)


@contextmanager
def testset_generation_errors_to_http() -> Generator[None, None, None]:
    try:
        with provider_selection_errors_to_http():
            yield
    except GENERATION_NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except GENERATION_UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except GENERATION_CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("testset_generation_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


@contextmanager
def testset_errors_to_http() -> Generator[None, None, None]:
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
        logger.error("testset_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
