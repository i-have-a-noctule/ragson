from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.indexes.errors import IndexBuildInProgressError
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexBuildBatching, IndexBuildRequest
from ragson_server.application.indexes.service import index_id_for, start_index_build
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.providers.errors import (
    CapabilityNotEnabledError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
)
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RESUME_IMPOSSIBLE_ERRORS = (
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
    CapabilityNotEnabledError,
    UnknownConnectionError,
    InvalidConnectionConfigurationError,
)
RESUME_POSTPONING_ERRORS = (
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    LocalModelNotDownloadedError,
    RagSdkError,
    AppDatabaseError,
    InfrastructureError,
)


@dataclass(frozen=True, slots=True)
class IndexBuildResumption:
    settings: Settings
    open_app_database: AppDatabaseOpener
    resolver: ProviderSelectionResolver
    pipeline_for: Callable[[ResolvedRoleKey, ClientLeases], Awaitable[IngestionPipeline]]
    registry: IndexBuildRegistry
    tables: KnowledgeBaseTables
    batching_for: Callable[[ResolvedRoleKey], IndexBuildBatching]
    active_vector_store: Callable[[ClientLeases], Awaitable[VectorStoreTarget]]


def _skip_reason(pending: PendingIndexBuild, resumption: IndexBuildResumption) -> str | None:
    if not resumption.settings.embedding_batches_enabled:
        return "embedding batches are turned off"
    known_knowledge_base_ids = available_knowledge_bases(
        resumption.settings.knowledge_bases_directory
    )
    if pending.knowledge_base_id not in known_knowledge_base_ids:
        return "the knowledge base no longer exists"
    is_default_index = pending.index_id == DEFAULT_INDEX_ID
    expected_index_id = index_id_for(pending.chunking, pending.options)
    if not is_default_index and expected_index_id != pending.index_id:
        return "the index id no longer matches its chunking and options"
    return None


async def _forget(
    pending: PendingIndexBuild, open_app_database: AppDatabaseOpener, reason: str
) -> None:
    collection = collection_name_for(
        pending.knowledge_base_id, pending.embedding_model, pending.index_id
    )
    async with open_app_database() as app_database:
        await app_database.index_builds.delete_pending(
            pending.knowledge_base_id, pending.embedding_model, pending.index_id
        )
        await app_database.index_builds.clear_checkpoint(collection)
    logger.warning(
        "index_build_resume_skipped",
        knowledge_base_id=pending.knowledge_base_id,
        index_id=pending.index_id,
        reason=reason,
    )


@dataclass(frozen=True, slots=True)
class _PreparedResume:
    pending: PendingIndexBuild
    selection: ProviderSelection
    embedding_key: ResolvedRoleKey
    pipeline: IngestionPipeline
    target: VectorStoreTarget


async def _prepared_resume(
    pending: PendingIndexBuild, resumption: IndexBuildResumption, leases: ClientLeases
) -> _PreparedResume | None:
    skip_reason = _skip_reason(pending, resumption)
    if skip_reason is not None:
        await _forget(pending, resumption.open_app_database, skip_reason)
        return None
    selection = ProviderSelection(
        connection_id=pending.embedding_connection_id, model=pending.embedding_model
    )
    try:
        embedding_key = await resumption.resolver.resolve_embedding(selection)
        pipeline = await resumption.pipeline_for(embedding_key, leases)
    except RESUME_IMPOSSIBLE_ERRORS as error:
        await _forget(pending, resumption.open_app_database, str(error))
        return None
    if not pipeline.supports_provider_batch:
        await _forget(
            pending,
            resumption.open_app_database,
            "the embedding model has no provider batch client",
        )
        return None
    return _PreparedResume(
        pending=pending,
        selection=selection,
        embedding_key=embedding_key,
        pipeline=pipeline,
        target=await resumption.active_vector_store(leases),
    )


def _start(
    prepared: _PreparedResume, resumption: IndexBuildResumption, leases: ClientLeases
) -> None:
    pending = prepared.pending
    start_index_build(
        pending.knowledge_base_id,
        IndexBuildRequest(
            chunking=pending.chunking,
            options=pending.options,
            replace_default=pending.index_id == DEFAULT_INDEX_ID,
            embedding=prepared.selection,
        ),
        prepared.pipeline,
        resumption.registry,
        resumption.tables,
        resumption.batching_for(prepared.embedding_key),
        target=prepared.target,
        leases=leases,
        has_default_index=True,
    )
    logger.info(
        "index_build_resumed",
        knowledge_base_id=pending.knowledge_base_id,
        index_id=pending.index_id,
    )


async def resume_index_builds(resumption: IndexBuildResumption) -> None:
    async with resumption.open_app_database() as app_database:
        pending_builds = await app_database.index_builds.list_pending()
    for pending in pending_builds:
        try:
            async with ClientLeases() as leases:
                prepared = await _prepared_resume(pending, resumption, leases)
                if prepared is not None:
                    _start(prepared, resumption, leases)
        except RESUME_POSTPONING_ERRORS as error:
            logger.warning(
                "index_build_resume_postponed",
                knowledge_base_id=pending.knowledge_base_id,
                index_id=pending.index_id,
                reason=str(error),
            )
        except IndexBuildInProgressError as error:
            logger.warning(
                "index_build_resume_skipped",
                knowledge_base_id=pending.knowledge_base_id,
                index_id=pending.index_id,
                reason=str(error),
            )
