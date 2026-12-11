import threading
from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, Form, HTTPException, status

from rag_sdk.authoring.validation import BundleValidator
from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.ingestion.pipeline import IngestionPipeline
from rag_sdk.knowledge.errors import (
    KnowledgeBaseError,
    MissingAssetError,
    UnknownKnowledgeBaseError,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.errors import VectorStoreOperationError
from rag_server.api.dependencies import (
    INVALID_PROVIDER_SELECTION_ERRORS,
    UNAVAILABLE_PROVIDER_ERRORS,
    provider_selection_errors_to_http,
    resolve_embedding_or_http,
)
from rag_server.api.knowledge_bases.schemas import IngestRequestBody
from rag_server.application.indexes.errors import (
    DefaultIndexDeletionError,
    IndexBuildInProgressError,
    UnknownIndexError,
    VectorStoreNotDefaultError,
)
from rag_server.application.indexes.schemas import IndexBuildBatching, IndexBuildRequest
from rag_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from rag_server.application.infrastructure.errors import (
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from rag_server.application.ingestion.schemas import ChunkingPreviewRequest
from rag_server.application.knowledge_base_drafts.errors import (
    BuiltInKnowledgeBaseError,
    DraftInProgressError,
    DraftNotReadyError,
    EmptyUploadError,
    ImportedKnowledgeBaseError,
    InvalidKnowledgeBaseIdError,
    KnowledgeBaseBusyError,
    KnowledgeBaseExistsError,
    KnowledgeBaseIdConflictError,
    UnknownDraftError,
    UnknownDraftFileError,
    UnsupportedUploadError,
    UploadLimitExceededError,
)
from rag_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from rag_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from rag_server.application.knowledge_base_drafts.service import KnowledgeBaseDraftService
from rag_server.application.knowledge_bases.errors import UnknownKnowledgeBaseFileError
from rag_server.application.knowledge_bases.tables import KnowledgeBaseTables
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.application.providers.schemas import ResolvedRoleKey
from rag_server.composition import (
    get_active_infrastructure_key,
    get_bundle_validators,
    get_document_converter,
    get_index_build_resume_store,
    get_index_build_stop_requested,
    get_ingestion_pipeline,
    get_knowledge_base_draft_registry,
    get_provider_factory,
    get_provider_selection_resolver,
    get_settings,
    get_tracing,
    get_vector_store_targets,
)
from rag_server.config import Settings
from rag_server.infrastructure.connections.errors import (
    SecretDecryptionError,
    UnknownConnectionError,
)
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

DEFAULT_EMBEDDING_FAILURES = (
    *INVALID_PROVIDER_SELECTION_ERRORS,
    *UNAVAILABLE_PROVIDER_ERRORS,
    SecretDecryptionError,
)
INCOMPLETE_EMBEDDING_SELECTION_DETAIL = (
    "embedding_connection_id and embedding_model must be provided together"
)
INCOMPLETE_LANGUAGE_MODEL_SELECTION_DETAIL = (
    "llm_connection_id and llm_model must be provided together"
)
DRAFT_NOT_FOUND_ERRORS = (
    UnknownDraftError,
    UnknownDraftFileError,
    UnknownKnowledgeBaseError,
    MissingAssetError,
)
CONTENTS_NOT_FOUND_ERRORS = (
    UnknownKnowledgeBaseError,
    UnknownKnowledgeBaseFileError,
    MissingAssetError,
)
DRAFT_CONFLICT_ERRORS = (
    BuiltInKnowledgeBaseError,
    DraftInProgressError,
    DraftNotReadyError,
    KnowledgeBaseIdConflictError,
    KnowledgeBaseBusyError,
    ImportedKnowledgeBaseError,
    KnowledgeBaseExistsError,
)
DRAFT_UNPROCESSABLE_ERRORS = (InvalidKnowledgeBaseIdError, EmptyUploadError)


def _ingestion_pipeline_or_http(
    selection: ProviderSelection | None, resolver: ProviderSelectionResolver
) -> IngestionPipeline:
    embedding_key = resolve_embedding_or_http(selection, resolver)
    with provider_selection_errors_to_http():
        return get_ingestion_pipeline(embedding_key, get_active_infrastructure_key())


def get_requested_ingestion_pipeline(
    body: IngestRequestBody | None = None,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> IngestionPipeline:
    return _ingestion_pipeline_or_http(body.embedding if body else None, resolver)


def get_index_build_embedding_key(
    request: IndexBuildRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedRoleKey:
    return resolve_embedding_or_http(request.embedding, resolver)


@contextmanager
def vector_store_target_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownConnectionError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except InfrastructureKindMismatchError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except (MissingInfrastructureConnectionError, InfrastructureUnavailableError) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


def requested_vector_store_target(
    vector_store_connection_id: str | None = None,
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
) -> VectorStoreTarget:
    with vector_store_target_errors_to_http():
        return targets.target(vector_store_connection_id)


def get_every_vector_store_target(
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
) -> list[VectorStoreTarget]:
    return targets.every_target()


def get_index_build_target(
    request: IndexBuildRequest, targets: VectorStoreTargets = Depends(get_vector_store_targets)
) -> VectorStoreTarget:
    with vector_store_target_errors_to_http():
        return targets.target(request.vector_store_connection_id)


def get_index_build_pipeline(
    embedding_key: ResolvedRoleKey = Depends(get_index_build_embedding_key),
    target: VectorStoreTarget = Depends(get_index_build_target),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
) -> IngestionPipeline:
    with provider_selection_errors_to_http(), vector_store_target_errors_to_http():
        return get_ingestion_pipeline(embedding_key, targets.infrastructure_key(target))


def get_index_build_batching(
    embedding_key: ResolvedRoleKey = Depends(get_index_build_embedding_key),
    stop_requested: threading.Event = Depends(get_index_build_stop_requested),
) -> IndexBuildBatching:
    return IndexBuildBatching(
        resume_store=get_index_build_resume_store,
        embedding_connection_id=embedding_key.connection_id,
        stop_requested=stop_requested,
    )


def requested_embedding_selection(
    embedding_connection_id: str | None = None, embedding_model: str | None = None
) -> ProviderSelection | None:
    if embedding_connection_id is None and embedding_model is None:
        return None
    if not embedding_connection_id or not embedding_model:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=INCOMPLETE_EMBEDDING_SELECTION_DETAIL,
        )
    return ProviderSelection(connection_id=embedding_connection_id, model=embedding_model)


def requested_embedding_model_name(
    selection: ProviderSelection | None = Depends(requested_embedding_selection),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    settings: Settings = Depends(get_settings),
) -> str:
    if selection is not None:
        return resolve_embedding_or_http(selection, resolver).model
    try:
        return resolver.resolve_embedding(None).model
    except DEFAULT_EMBEDDING_FAILURES:
        return settings.embedding_model


def get_preview_embedding_model(
    request: ChunkingPreviewRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> EmbeddingModel:
    embedding_key = resolve_embedding_or_http(request.embedding, resolver)
    with provider_selection_errors_to_http():
        return get_provider_factory().embedding_model(embedding_key)


def requested_language_model_selection(
    llm_connection_id: str | None = Form(default=None), llm_model: str | None = Form(default=None)
) -> ProviderSelection | None:
    if llm_connection_id is None and llm_model is None:
        return None
    if not llm_connection_id or not llm_model:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=INCOMPLETE_LANGUAGE_MODEL_SELECTION_DETAIL,
        )
    return ProviderSelection(connection_id=llm_connection_id, model=llm_model)


def get_organiser_model_resolver(
    settings: Settings = Depends(get_settings),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> OrganiserModelResolver:
    return OrganiserModelResolver(
        resolver=resolver, factory=get_provider_factory(), settings=settings
    )


def get_knowledge_base_tables(settings: Settings = Depends(get_settings)) -> KnowledgeBaseTables:
    return KnowledgeBaseTables(settings=settings, converter_of=get_document_converter)


def get_knowledge_base_draft_service(
    settings: Settings = Depends(get_settings),
    registry: KnowledgeBaseDraftRegistry = Depends(get_knowledge_base_draft_registry),
    converter: DocumentConverter = Depends(get_document_converter),
    validators: tuple[BundleValidator, ...] = Depends(get_bundle_validators),
    organisers: OrganiserModelResolver = Depends(get_organiser_model_resolver),
    tracing: TracingRuntime = Depends(get_tracing),
) -> KnowledgeBaseDraftService:
    return KnowledgeBaseDraftService(
        settings=settings,
        registry=registry,
        converter=converter,
        validators=validators,
        organisers=organisers,
        tracing=tracing,
    )


@contextmanager
def knowledge_base_draft_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except DRAFT_NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except DRAFT_CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UploadLimitExceededError as error:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=str(error)
        ) from error
    except UnsupportedUploadError as error:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail=str(error)
        ) from error
    except DRAFT_UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except VectorStoreOperationError as error:
        logger.error("knowledge_base_delete_store_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


@contextmanager
def index_deletion_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownIndexError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except (
        DefaultIndexDeletionError,
        IndexBuildInProgressError,
        VectorStoreNotDefaultError,
    ) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@contextmanager
def knowledge_base_contents_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except CONTENTS_NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except KnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
