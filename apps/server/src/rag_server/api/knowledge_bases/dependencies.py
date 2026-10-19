from fastapi import Depends, HTTPException, status

from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.ingestion.pipeline import IngestionPipeline
from rag_server.api.dependencies import (
    INVALID_PROVIDER_SELECTION_ERRORS,
    UNAVAILABLE_PROVIDER_ERRORS,
    provider_selection_errors_to_http,
    resolve_embedding_or_http,
)
from rag_server.api.knowledge_bases.schemas import IngestRequestBody
from rag_server.application.indexes.schemas import IndexBuildRequest
from rag_server.application.ingestion.schemas import ChunkingPreviewRequest
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.composition import (
    get_active_infrastructure_key,
    get_ingestion_pipeline,
    get_provider_factory,
    get_provider_selection_resolver,
    get_settings,
)
from rag_server.config import Settings
from rag_server.infrastructure.connections.errors import SecretDecryptionError

DEFAULT_EMBEDDING_FAILURES = (
    *INVALID_PROVIDER_SELECTION_ERRORS,
    *UNAVAILABLE_PROVIDER_ERRORS,
    SecretDecryptionError,
)
INCOMPLETE_EMBEDDING_SELECTION_DETAIL = (
    "embedding_connection_id and embedding_model must be provided together"
)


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


def get_index_build_pipeline(
    request: IndexBuildRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> IngestionPipeline:
    return _ingestion_pipeline_or_http(request.embedding, resolver)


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
