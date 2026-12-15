import asyncio
from collections.abc import Sequence

from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.ingestion.errors import (
    EmbeddingDimensionsChangedError,
    EmbeddingModelMismatchError,
    IngestionInterruptedError,
)
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import COLLECTION_NAME_PREFIX, collection_name_prefix_for
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.knowledge_base_drafts.storage import knowledge_base_origin
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseBootstrapStoppedError
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.schemas import (
    BootstrapOutcome,
    BootstrapSummary,
    KnowledgeBaseOrigin,
)
from ragson_server.application.knowledge_bases.service import run_ingestion
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

EMBEDDING_CHANGE_ERRORS = (EmbeddingModelMismatchError, EmbeddingDimensionsChangedError)

CollectionStore = VectorStore | LexicalStore


async def bootstrap_knowledge_bases(
    settings: Settings,
    pipeline: IngestionPipeline,
    vector_store: VectorStore,
    graph_store: GraphStore | None,
    lexical_store: LexicalStore,
    *,
    tables: KnowledgeBaseTables,
    default_indexes: DefaultIndexes,
    vector_store_targets: Sequence[VectorStoreTarget],
    entity_graphs: EntityGraphs | None = None,
    unreachable_vector_store_connection_ids: frozenset[str] = frozenset(),
    rebuild_knowledge_base_ids: frozenset[str] = frozenset(),
    stop_requested: asyncio.Event | None = None,
) -> BootstrapSummary:
    disk_knowledge_base_ids = available_knowledge_bases(settings.knowledge_bases_directory)
    pruned_collections = await _prune_orphaned_collections(
        vector_store, "vector", disk_knowledge_base_ids
    )
    pruned_lexical_collections = await _prune_orphaned_collections(
        lexical_store, "lexical", disk_knowledge_base_ids
    )
    pruned_graph_knowledge_bases = await _prune_orphaned_graph_knowledge_bases(
        graph_store, disk_knowledge_base_ids
    )
    if entity_graphs is not None:
        await _prune_entity_graphs(entity_graphs, disk_knowledge_base_ids, vector_store_targets)

    outcomes: dict[str, BootstrapOutcome] = {}
    for knowledge_base_id in disk_knowledge_base_ids:
        if stop_requested is not None and stop_requested.is_set():
            raise KnowledgeBaseBootstrapStoppedError
        if knowledge_base_origin(knowledge_base_id, settings) is KnowledgeBaseOrigin.BENCHMARK:
            continue
        if knowledge_base_id in rebuild_knowledge_base_ids:
            outcomes[knowledge_base_id] = await _rebuild_knowledge_base(
                pipeline, knowledge_base_id, tables, stop_requested
            )
            continue
        if await _skips_sync(
            pipeline,
            knowledge_base_id,
            default_indexes,
            vector_store_targets,
            unreachable_vector_store_connection_ids,
        ):
            continue
        outcomes[knowledge_base_id] = await _sync_knowledge_base(
            pipeline, knowledge_base_id, tables, stop_requested
        )
    summary = BootstrapSummary(
        ingested=_knowledge_bases_with_outcome(outcomes, "ingested"),
        rebuilt=_knowledge_bases_with_outcome(outcomes, "rebuilt"),
        failed=_knowledge_bases_with_outcome(outcomes, "failed"),
        pruned_collections=tuple(pruned_collections),
        pruned_lexical_collections=tuple(pruned_lexical_collections),
        pruned_graph_knowledge_bases=tuple(pruned_graph_knowledge_bases),
    )
    logger.info(
        "bootstrap_completed",
        ingested=len(summary.ingested),
        rebuilt=len(summary.rebuilt),
        failed=len(summary.failed),
        pruned_collections=len(pruned_collections),
        pruned_lexical_collections=len(pruned_lexical_collections),
        pruned_graph_knowledge_bases=len(pruned_graph_knowledge_bases),
    )
    return summary


def _knowledge_bases_with_outcome(
    outcomes: dict[str, BootstrapOutcome], wanted_outcome: BootstrapOutcome
) -> tuple[str, ...]:
    return tuple(
        knowledge_base_id
        for knowledge_base_id, outcome in outcomes.items()
        if outcome == wanted_outcome
    )


# The default index belongs to the knowledge base, so a new role model or store never re-embeds it.
# A default the sync cannot see (a stopped store) may still exist, so the sync waits for the next
# boot instead of building a second default in the active store.
async def _skips_sync(
    pipeline: IngestionPipeline,
    knowledge_base_id: str,
    default_indexes: DefaultIndexes,
    vector_store_targets: Sequence[VectorStoreTarget],
    unreachable_vector_store_connection_ids: frozenset[str],
) -> bool:
    try:
        default_index = await default_indexes.chosen(
            knowledge_base_id,
            vector_store_targets,
            current_embedding_model=pipeline.embedding_model_name,
        )
    except RagSdkError as error:
        logger.warning(
            "bootstrap_default_index_unreadable",
            knowledge_base_id=knowledge_base_id,
            error=str(error),
        )
        # With only the sync's own store, it writes there as before; with another store in play,
        # the default it could not read may live in that store.
        return any(
            target.connection_id != pipeline.vector_store_connection_id
            for target in vector_store_targets
        )
    if default_index is None and unreachable_vector_store_connection_ids:
        logger.warning(
            "bootstrap_knowledge_base_waits_for_store",
            knowledge_base_id=knowledge_base_id,
            unreachable_vector_store_connection_ids=sorted(unreachable_vector_store_connection_ids),
        )
        return True
    lives_elsewhere = default_index is not None and (
        default_index.embedding_model != pipeline.embedding_model_name
        or default_index.vector_store_connection_id != pipeline.vector_store_connection_id
    )
    if default_index is not None and lives_elsewhere:
        logger.info(
            "bootstrap_knowledge_base_skipped",
            knowledge_base_id=knowledge_base_id,
            default_embedding_model=default_index.embedding_model,
            default_vector_store_connection_id=default_index.vector_store_connection_id,
            role_embedding_model=pipeline.embedding_model_name,
        )
    return lives_elsewhere


async def _sync_knowledge_base(
    pipeline: IngestionPipeline,
    knowledge_base_id: str,
    tables: KnowledgeBaseTables,
    stop_requested: asyncio.Event | None,
) -> BootstrapOutcome:
    try:
        report = await run_ingestion(
            pipeline,
            knowledge_base_id,
            chunking=None,
            rebuild=False,
            tables=tables,
            stop_requested=stop_requested,
        )
    except IngestionInterruptedError as error:
        raise KnowledgeBaseBootstrapStoppedError from error
    except EMBEDDING_CHANGE_ERRORS as error:
        logger.warning(
            "bootstrap_model_mismatch_rebuilding",
            knowledge_base_id=knowledge_base_id,
            error=str(error),
        )
        return await _rebuild_knowledge_base(pipeline, knowledge_base_id, tables, stop_requested)
    except RagSdkError:
        logger.exception("bootstrap_knowledge_base_failed", knowledge_base_id=knowledge_base_id)
        return "failed"
    logger.info(
        "bootstrap_knowledge_base_synced",
        knowledge_base_id=knowledge_base_id,
        concepts=report.concepts,
        chunks_upserted=report.chunks_upserted,
        chunks_unchanged=report.chunks_unchanged,
        chunks_deleted=report.chunks_deleted,
        edges_created=report.edges_created,
        duration_ms=report.duration_ms,
        rebuilt=report.rebuilt,
        skipped_unchanged=report.skipped_unchanged,
    )
    return "ingested"


async def _rebuild_knowledge_base(
    pipeline: IngestionPipeline,
    knowledge_base_id: str,
    tables: KnowledgeBaseTables,
    stop_requested: asyncio.Event | None,
) -> BootstrapOutcome:
    try:
        await run_ingestion(
            pipeline,
            knowledge_base_id,
            chunking=None,
            rebuild=True,
            tables=tables,
            stop_requested=stop_requested,
        )
    except IngestionInterruptedError as error:
        raise KnowledgeBaseBootstrapStoppedError from error
    except RagSdkError:
        logger.exception("bootstrap_rebuild_failed", knowledge_base_id=knowledge_base_id)
        return "failed"
    return "rebuilt"


async def _prune_orphaned_collections(
    store: CollectionStore, store_label: str, disk_knowledge_base_ids: list[str]
) -> list[str]:
    expected_prefixes = [
        collection_name_prefix_for(knowledge_base_id)
        for knowledge_base_id in disk_knowledge_base_ids
    ]
    try:
        stored_collections = await store.list_collections()
    except RagSdkError as error:
        logger.warning("bootstrap_orphan_scan_failed", store=store_label, error=str(error))
        return []
    orphaned_collections = [
        collection
        for collection in stored_collections
        if collection.startswith(COLLECTION_NAME_PREFIX)
        and not any(collection.startswith(prefix) for prefix in expected_prefixes)
    ]
    if not disk_knowledge_base_ids and orphaned_collections:
        logger.warning(
            "bootstrap_pruning_all_stores",
            store=store_label,
            knowledge_bases_directory_hint="check KNOWLEDGE_BASES_DIRECTORY",
        )
    pruned: list[str] = []
    for collection in orphaned_collections:
        try:
            await store.delete_collection(collection)
            pruned.append(collection)
            logger.info("bootstrap_collection_pruned", store=store_label, collection=collection)
        except RagSdkError as error:
            logger.warning(
                "bootstrap_prune_failed", store=store_label, collection=collection, error=str(error)
            )
    return pruned


async def _prune_entity_graphs(
    entity_graphs: EntityGraphs,
    disk_knowledge_base_ids: list[str],
    vector_store_targets: Sequence[VectorStoreTarget],
) -> None:
    try:
        pruned_graph_ids = await entity_graphs.prune(disk_knowledge_base_ids, vector_store_targets)
    except (RagSdkError, AppDatabaseError) as error:
        logger.warning("bootstrap_orphan_scan_failed", store="entity_graph", error=str(error))
        return
    if pruned_graph_ids:
        logger.info("bootstrap_entity_graphs_pruned", graph_ids=pruned_graph_ids)


async def _prune_orphaned_graph_knowledge_bases(
    graph_store: GraphStore | None, disk_knowledge_base_ids: list[str]
) -> list[str]:
    if graph_store is None:
        return []
    disk_ids = set(disk_knowledge_base_ids)
    try:
        stored_knowledge_base_ids = await graph_store.list_knowledge_base_ids()
    except RagSdkError as error:
        logger.warning("bootstrap_orphan_scan_failed", store="graph", error=str(error))
        return []
    orphaned_knowledge_base_ids = [
        knowledge_base_id
        for knowledge_base_id in stored_knowledge_base_ids
        if knowledge_base_id not in disk_ids
    ]
    pruned: list[str] = []
    for knowledge_base_id in orphaned_knowledge_base_ids:
        try:
            await graph_store.delete_knowledge_base(knowledge_base_id)
            pruned.append(knowledge_base_id)
            logger.info(
                "bootstrap_graph_knowledge_base_pruned", knowledge_base_id=knowledge_base_id
            )
        except RagSdkError as error:
            logger.warning(
                "bootstrap_prune_failed",
                store="graph",
                knowledge_base_id=knowledge_base_id,
                error=str(error),
            )
    return pruned
