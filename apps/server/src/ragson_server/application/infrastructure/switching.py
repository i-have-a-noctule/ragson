import asyncio
from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.stores import VectorStoreTargets
from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.application.infrastructure.errors import InfrastructureUnavailableError
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.registry import DatabaseCopyTracker
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.infrastructure.schemas import (
    ActiveConnectionChange,
    InfrastructureChange,
    InfrastructureConnectionView,
    InfrastructureSideEffects,
    UpdateInfrastructureDefaultsRequest,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.knowledge_bases.schemas import IngestionClients
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.providers.errors import MissingProviderRoleError
from ragson_server.application.testsets.service import seed_testsets
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.catalogs.schemas import InfrastructureKind
from ragson_server.infrastructure.connections.errors import (
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

BOOTSTRAP_SKIPPING_ERRORS = (
    MissingProviderRoleError,
    UnknownConnectionError,
    LocalModelNotDownloadedError,
    SecretsStorageUnavailableError,
)
DATABASE_COPY_FAILURES = (RagSdkError, AppDatabaseError, InfrastructureUnavailableError)

COPY_ERROR_MAX_CHARACTERS = 200
# The active vector store is only the default for new indexes: existing indexes stay where they are.
REINDEXING_KINDS = frozenset({InfrastructureKind.GRAPH_STORE, InfrastructureKind.LEXICAL_STORE})
DEFAULTS_SWITCH_LOCK = asyncio.Lock()

KnowledgeBaseReindex = Callable[[], Awaitable[None]]
CallSettingsReload = Callable[[], Awaitable[None]]
BackgroundTaskScheduler = Callable[..., None]


def plan_infrastructure_side_effects(
    changes: Sequence[ActiveConnectionChange],
) -> InfrastructureSideEffects:
    changes_by_kind = {change.kind: change for change in changes if change.changed}
    needs_reindex = any(
        change.kind in REINDEXING_KINDS and change.current_connection_id is not None
        for change in changes_by_kind.values()
    )
    return InfrastructureSideEffects(
        reindexes_knowledge_bases=needs_reindex,
        database_change=changes_by_kind.get(InfrastructureKind.DATABASE),
    )


def schedule_reindex_if_activated(
    connection: InfrastructureConnectionView,
    *,
    reindex: KnowledgeBaseReindex,
    schedule: BackgroundTaskScheduler,
) -> None:
    activated_reindexing_kind = connection.active and connection.kind in REINDEXING_KINDS
    if activated_reindexing_kind:
        schedule(reindex)


async def reindex_knowledge_bases(
    *,
    lock: asyncio.Lock,
    settings: Settings,
    ingestion_clients: Callable[[ClientLeases], Awaitable[IngestionClients]],
    tables: KnowledgeBaseTables,
    default_indexes: DefaultIndexes,
    vector_store_targets: Callable[[ClientLeases], VectorStoreTargets],
    tracing: TracingRuntime,
) -> None:
    async with lock, ClientLeases() as leases:
        logger.info("knowledge_base_reindex_started")
        try:
            clients = await ingestion_clients(leases)
        except (*BOOTSTRAP_SKIPPING_ERRORS, InfrastructureUnavailableError) as error:
            logger.warning("knowledge_base_reindex_skipped", reason=str(error))
            return
        targets = vector_store_targets(leases)
        summary = await bootstrap_knowledge_bases(
            settings,
            clients.pipeline,
            clients.vector_store,
            clients.graph_store,
            clients.lexical_store,
            tables=tables,
            default_indexes=default_indexes,
            vector_store_targets=await targets.every_target(),
            unreachable_vector_store_connection_ids=await targets.unreachable_connection_ids(),
        )
        await run_blocking(BlockingPool.FILES_AND_CPU, tracing.flush)
        logger.info(
            "knowledge_base_reindex_finished",
            ingested=len(summary.ingested),
            rebuilt=len(summary.rebuilt),
            failed=len(summary.failed),
        )


def _short_error(error: Exception) -> str:
    first_line = (str(error).splitlines() or [type(error).__name__])[0]
    return first_line[:COPY_ERROR_MAX_CHARACTERS]


async def _copy_previous_database(
    previous_key: ConnectionKey,
    current_key: ConnectionKey,
    *,
    factory: InfrastructureFactory,
    tracker: DatabaseCopyTracker,
) -> None:
    try:
        async with ClientLeases() as leases:
            copy_counts = await copy_app_data(
                await factory.app_database(previous_key, leases),
                await factory.app_database(current_key, leases),
            )
    except DATABASE_COPY_FAILURES as error:
        logger.exception(
            "database_copy_failed",
            source=previous_key.connection_id,
            target=current_key.connection_id,
        )
        tracker.fail(_short_error(error))
        return
    tracker.finish(copy_counts)
    logger.info(
        "database_copy_finished",
        testsets=copy_counts.testsets_copied,
        experiments=copy_counts.experiments_copied,
    )


async def activate_database(
    previous_key: ConnectionKey,
    current_key: ConnectionKey,
    *,
    copies_data: bool,
    factory: InfrastructureFactory,
    tracker: DatabaseCopyTracker,
    testsets_directory: Path,
    reload_call_settings: CallSettingsReload,
) -> None:
    if copies_data:
        await _copy_previous_database(previous_key, current_key, factory=factory, tracker=tracker)
    await reload_call_settings()
    try:
        async with ClientLeases() as leases:
            app_database = await factory.app_database(current_key, leases)
            seeded_testsets = await seed_testsets(
                app_database.testsets, app_database.app_settings, testsets_directory
            )
    except DATABASE_COPY_FAILURES:
        logger.exception("testsets_seed_failed", target=current_key.connection_id)
        return
    logger.info("testsets_seeded", count=seeded_testsets, target=current_key.connection_id)


async def apply_infrastructure_defaults(
    request: UpdateInfrastructureDefaultsRequest,
    *,
    connections: InfrastructureConnectionService,
    resolver: InfrastructureResolver,
    factory: InfrastructureFactory,
    tracker: DatabaseCopyTracker,
    testsets_directory: Path,
    reindex: KnowledgeBaseReindex,
    reload_call_settings: CallSettingsReload,
    schedule: BackgroundTaskScheduler,
) -> InfrastructureChange:
    async with DEFAULTS_SWITCH_LOCK:
        return await _apply_infrastructure_defaults(
            request,
            connections=connections,
            resolver=resolver,
            factory=factory,
            tracker=tracker,
            testsets_directory=testsets_directory,
            reindex=reindex,
            reload_call_settings=reload_call_settings,
            schedule=schedule,
        )


async def _apply_infrastructure_defaults(
    request: UpdateInfrastructureDefaultsRequest,
    *,
    connections: InfrastructureConnectionService,
    resolver: InfrastructureResolver,
    factory: InfrastructureFactory,
    tracker: DatabaseCopyTracker,
    testsets_directory: Path,
    reindex: KnowledgeBaseReindex,
    reload_call_settings: CallSettingsReload,
    schedule: BackgroundTaskScheduler,
) -> InfrastructureChange:
    if InfrastructureKind.DATABASE in request.active:
        tracker.ensure_idle()
    previous_database_key = await resolver.resolve_required(InfrastructureKind.DATABASE)
    side_effects = plan_infrastructure_side_effects(
        await connections.update_defaults(request.active)
    )
    if side_effects.reindexes_knowledge_bases:
        schedule(reindex)
    copies_database_data = side_effects.database_change is not None and request.copy_database_data
    if side_effects.database_change is not None:
        current_database_key = await resolver.resolve_required(InfrastructureKind.DATABASE)
        if copies_database_data:
            tracker.start(previous_database_key.connection_id, current_database_key.connection_id)
        schedule(
            activate_database,
            previous_database_key,
            current_database_key,
            copies_data=copies_database_data,
            factory=factory,
            tracker=tracker,
            testsets_directory=testsets_directory,
            reload_call_settings=reload_call_settings,
        )
    return InfrastructureChange(
        defaults=await connections.defaults_view(),
        reindex_started=side_effects.reindexes_knowledge_bases,
        database_copy_started=copies_database_data,
    )
