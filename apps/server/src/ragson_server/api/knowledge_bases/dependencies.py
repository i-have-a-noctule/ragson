import asyncio
from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, Form, HTTPException, status
from pydantic import ValidationError

from ragson_sdk.authoring.validation import BundleValidator
from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.knowledge.errors import (
    KnowledgeBaseError,
    MissingAssetError,
    UnknownKnowledgeBaseError,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.errors import VectorStoreOperationError
from ragson_server.api.dependencies import (
    default_index_search_or_http,
    provider_selection_errors_to_http,
    resolve_embedding_or_http,
    role_embedding_model_or_none,
    vector_store_target_errors_to_http,
)
from ragson_server.api.knowledge_bases.schemas import IngestRequestBody
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.document_parses.service import DocumentParses
from ragson_server.application.entity_graphs.errors import (
    EntityGraphBuildInProgressError,
    EntityGraphManagementError,
)
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.errors import (
    DefaultIndexDeletionError,
    IndexBuildInProgressError,
    UnknownIndexError,
    VectorStoreNotDefaultError,
)
from ragson_server.application.indexes.schemas import IndexBuildBatching, IndexBuildRequest
from ragson_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from ragson_server.application.ingestion.schemas import ChunkingPreviewRequest
from ragson_server.application.knowledge_base_drafts.errors import (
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
from ragson_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from ragson_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from ragson_server.application.knowledge_base_drafts.service import KnowledgeBaseDraftService
from ragson_server.application.knowledge_bases.errors import UnknownKnowledgeBaseFileError
from ragson_server.application.knowledge_bases.service import (
    DefaultIndexReading,
    ensure_knowledge_base_exists,
)
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.composition import (
    get_active_infrastructure_key,
    get_app_database_opener,
    get_bundle_validators,
    get_client_leases,
    get_default_indexes,
    get_document_converter,
    get_document_parser_resolver,
    get_document_parses,
    get_index_build_stop_requested,
    get_ingestion_pipeline,
    get_knowledge_base_draft_registry,
    get_pdf_pages,
    get_provider_factory,
    get_provider_selection_resolver,
    get_settings,
    get_tracing,
    get_vector_store_targets,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INCOMPLETE_EMBEDDING_SELECTION_DETAIL = (
    "embedding_connection_id and embedding_model must be provided together"
)
INCOMPLETE_LANGUAGE_MODEL_SELECTION_DETAIL = (
    "llm_connection_id and llm_model must be provided together"
)
PARSER_MODEL_WITHOUT_PARSER_DETAIL = "parser_model needs a parser"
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


async def _ingestion_pipeline_or_http(
    selection: ProviderSelection | None,
    resolver: ProviderSelectionResolver,
    leases: ClientLeases,
) -> IngestionPipeline:
    embedding_key = await resolve_embedding_or_http(selection, resolver)
    with provider_selection_errors_to_http():
        return await get_ingestion_pipeline(
            embedding_key, await get_active_infrastructure_key(), leases
        )


async def get_requested_ingestion_pipeline(
    knowledge_base_id: str,
    body: IngestRequestBody | None = None,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    defaults: DefaultIndexes = Depends(get_default_indexes),
    leases: ClientLeases = Depends(get_client_leases),
) -> IngestionPipeline:
    """A named embedding ingests into the active store; else the default index is ingested."""
    selection = body.embedding if body else None
    search = (
        None
        if selection is not None
        else await default_index_search_or_http([knowledge_base_id], targets, defaults, resolver)
    )
    if search is None:
        return await _ingestion_pipeline_or_http(selection, resolver, leases)
    embedding_key = await resolve_embedding_or_http(search.embedding, resolver)
    with provider_selection_errors_to_http(), vector_store_target_errors_to_http():
        return await get_ingestion_pipeline(
            embedding_key,
            await targets.infrastructure_key(
                await targets.target(search.vector_store_connection_id)
            ),
            leases,
        )


async def get_index_build_embedding_key(
    request: IndexBuildRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedRoleKey:
    return await resolve_embedding_or_http(request.embedding, resolver)


async def requested_vector_store_target(
    vector_store_connection_id: str | None = None,
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
) -> VectorStoreTarget:
    with vector_store_target_errors_to_http():
        return await targets.target(vector_store_connection_id)


async def get_every_vector_store_target(
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
) -> list[VectorStoreTarget]:
    return await targets.every_target()


async def get_index_build_target(
    request: IndexBuildRequest, targets: VectorStoreTargets = Depends(get_vector_store_targets)
) -> VectorStoreTarget:
    with vector_store_target_errors_to_http():
        return await targets.target(request.vector_store_connection_id)


async def get_index_build_pipeline(
    embedding_key: ResolvedRoleKey = Depends(get_index_build_embedding_key),
    target: VectorStoreTarget = Depends(get_index_build_target),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    leases: ClientLeases = Depends(get_client_leases),
) -> IngestionPipeline:
    with provider_selection_errors_to_http(), vector_store_target_errors_to_http():
        return await get_ingestion_pipeline(
            embedding_key, await targets.infrastructure_key(target), leases
        )


def get_index_build_batching(
    embedding_key: ResolvedRoleKey = Depends(get_index_build_embedding_key),
    stop_requested: asyncio.Event = Depends(get_index_build_stop_requested),
    app_database_opener: AppDatabaseOpener = Depends(get_app_database_opener),
) -> IndexBuildBatching:
    return IndexBuildBatching(
        open_app_database=app_database_opener,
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


async def role_embedding_model(
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    settings: Settings = Depends(get_settings),
) -> str:
    """The model of the Embedding role; the default index prefers it when nothing is recorded."""
    return await role_embedding_model_or_none(resolver) or settings.embedding_model


async def requested_embedding_model_or_none(
    selection: ProviderSelection | None = Depends(requested_embedding_selection),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> str | None:
    if selection is None:
        return None
    return (await resolve_embedding_or_http(selection, resolver)).model


async def requested_embedding_model_name(
    requested_model: str | None = Depends(requested_embedding_model_or_none),
    role_model: str = Depends(role_embedding_model),
) -> str:
    return requested_model or role_model


async def get_default_index_reading(
    requested_model: str | None = Depends(requested_embedding_model_or_none),
    role_model: str = Depends(role_embedding_model),
    targets: list[VectorStoreTarget] = Depends(get_every_vector_store_target),
    defaults: DefaultIndexes = Depends(get_default_indexes),
) -> DefaultIndexReading:
    return DefaultIndexReading(
        targets=targets,
        defaults=defaults,
        requested_embedding_model=requested_model,
        current_embedding_model=role_model,
    )


async def get_preview_embedding_model(
    request: ChunkingPreviewRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> EmbeddingModel:
    embedding_key = await resolve_embedding_or_http(request.embedding, resolver)
    with provider_selection_errors_to_http():
        return await get_provider_factory().embedding_model(embedding_key)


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
    parses: DocumentParses = Depends(get_document_parses),
    validators: tuple[BundleValidator, ...] = Depends(get_bundle_validators),
    organisers: OrganiserModelResolver = Depends(get_organiser_model_resolver),
    tracing: TracingRuntime = Depends(get_tracing),
) -> KnowledgeBaseDraftService:
    return KnowledgeBaseDraftService(
        settings=settings,
        registry=registry,
        converter=converter,
        parses=parses,
        pdf_pages=get_pdf_pages(),
        validators=validators,
        organisers=organisers,
        tracing=tracing,
    )


def _named_parser_or_http(
    parser: DocumentParserName | None, parser_model: str | None
) -> IndexOptions:
    try:
        return IndexOptions(parser=parser, parser_model=parser_model)
    except ValidationError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=PARSER_MODEL_WITHOUT_PARSER_DETAIL,
        ) from error


async def parser_options_or_http(
    options: IndexOptions, parsers: DocumentParserResolver
) -> IndexOptions:
    """The options with the model of the parser filled in; 422 for a parser that can not read."""
    try:
        return await parsers.resolved_options(options)
    except DocumentParserUnavailableError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error


async def requested_parser(
    parser: DocumentParserName | None = None,
    parser_model: str | None = None,
    parsers: DocumentParserResolver = Depends(get_document_parser_resolver),
) -> IndexOptions:
    return await parser_options_or_http(_named_parser_or_http(parser, parser_model), parsers)


async def requested_draft_parser(
    parser: DocumentParserName | None = Form(default=None),
    parser_model: str | None = Form(default=None),
    parsers: DocumentParserResolver = Depends(get_document_parser_resolver),
) -> IndexOptions:
    return await parser_options_or_http(_named_parser_or_http(parser, parser_model), parsers)


def ensure_known_knowledge_base_or_404(knowledge_base_id: str, settings: Settings) -> None:
    try:
        ensure_knowledge_base_exists(knowledge_base_id, settings)
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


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
        EntityGraphBuildInProgressError,
    ) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@contextmanager
def entity_graph_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownIndexError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except EntityGraphManagementError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@contextmanager
def knowledge_base_contents_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except CONTENTS_NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except KnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
