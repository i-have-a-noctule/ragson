import re
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime
from functools import partial
from typing import assert_never

from ragson_sdk.chunking.schemas import (
    ChunkContextMode,
    ChunkingConfig,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    SentenceWindowChunking,
    WholeDocumentChunking,
)
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.ingestion.errors import IngestionInterruptedError
from ragson_sdk.ingestion.index_options import IndexOptions, VectorQuantization
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalCopyRequest
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.footprint import estimated_footprint
from ragson_sdk.vector_stores.naming import (
    INDEX_DIGEST_LENGTH,
    collection_name_for,
    collection_name_prefix_for,
    index_collections_prefix_for,
)
from ragson_sdk.vector_stores.schemas import CollectionCopyRequest, VectorCollection
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.entity_graphs.schemas import IndexLocation
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.defaults import (
    RECORD_STORE_FAILURES,
    DefaultIndexes,
    default_index_candidates,
)
from ragson_server.application.indexes.errors import (
    DefaultIndexDeletionError,
    IndexAlreadyDefaultError,
    IndexBuildInProgressError,
    UnknownIndexError,
    VectorStoreNotDefaultError,
)
from ragson_server.application.indexes.option_catalog import ensure_embedding_dimensions_supported
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import (
    DefaultIndexCandidate,
    IndexBuild,
    IndexBuildBatching,
    IndexBuildRequest,
    IndexInfo,
    IndexStatus,
)
from ragson_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from ragson_server.application.knowledge_bases.service import ingest_lock_for, run_ingestion
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)
UNEXPECTED_BUILD_FAILURE = "index build stopped by an unexpected error; see server logs"
INTERRUPTED_BUILD_FAILURE = "index build stopped by a server shutdown; it resumes on the next start"
BREADCRUMB_INDEX_SUFFIX = "-breadcrumb"
ROWS_AS_TEXT_INDEX_SUFFIX = "-rows"
CHUNK_CONTEXT_INDEX_SUFFIXES = {
    ChunkContextMode.NONE: "",
    ChunkContextMode.CONTEXTUAL: "-contextual",
    ChunkContextMode.LATE: "-late",
}
UNSAFE_INDEX_ID_CHARACTERS = re.compile(r"[^a-z0-9.]+")


def index_id_for(chunking: ChunkingConfig, options: IndexOptions) -> str:
    return f"{_chunking_index_id(chunking)}{_options_suffix(options)}"


def _index_id_part(text: str) -> str:
    return UNSAFE_INDEX_ID_CHARACTERS.sub("-", text.lower()).strip("-")


# The parser comes first: its model name can hold any text, so the fixed parts end the id.
def _options_suffix(options: IndexOptions) -> str:
    suffix = ""
    if options.parser is not None:
        suffix += f"-parser-{_index_id_part(options.parser)}"
    if options.parser_model is not None:
        suffix += f"-{_index_id_part(options.parser_model)}"
    if options.embedding_dimensions is not None:
        suffix += f"-dim-{options.embedding_dimensions}"
    if options.quantization is not VectorQuantization.NONE:
        suffix += f"-{options.quantization}"
    return suffix


def _chunking_index_id(chunking: ChunkingConfig) -> str:
    chunker_index_id = _chunker_index_id(chunking)
    if chunking.tabular_strategy is TabularStrategy.ROWS_AS_TEXT:
        chunker_index_id = f"{chunker_index_id}{ROWS_AS_TEXT_INDEX_SUFFIX}"
    chunker_index_id = f"{chunker_index_id}{CHUNK_CONTEXT_INDEX_SUFFIXES[chunking.chunk_context]}"
    if chunking.include_breadcrumb:
        return f"{chunker_index_id}{BREADCRUMB_INDEX_SUFFIX}"
    return chunker_index_id


def _chunker_index_id(chunking: ChunkingConfig) -> str:
    match chunking:
        case WholeDocumentChunking():
            index_id = "whole-doc"
        case FixedSizeChunking():
            index_id = f"fixed-size-{chunking.chunk_size}-{chunking.chunk_overlap}"
        case RecursiveChunking():
            index_id = f"recursive-{chunking.chunk_size}-{chunking.chunk_overlap}"
        case SentenceChunking():
            index_id = f"sentence-{chunking.sentences_per_chunk}-{chunking.sentence_overlap}"
        case MarkdownHeadingsChunking():
            index_id = f"markdown-headings-{chunking.min_section_characters}"
        case SemanticChunking():
            index_id = (
                f"semantic-p{chunking.breakpoint_percentile}"
                f"-buffer{chunking.sentence_buffer_size}-max{chunking.max_chunk_characters}"
            )
        case ParentChildChunking():
            index_id = (
                f"parent-child-{chunking.parent_chunk_characters}-{chunking.child_chunk_characters}"
            )
        case SentenceWindowChunking():
            index_id = f"sentence-window-{chunking.window_sentences}"
        case _:
            assert_never(chunking)
    return index_id


def _record_build_progress(build: IndexBuild, update: ProgressUpdate) -> None:
    build.progress = update


async def _index_collections(
    vector_store: VectorStore, knowledge_base_id: str, embedding_model: str
) -> list[str]:
    default_collection = collection_name_for(knowledge_base_id, embedding_model)
    variant_prefix = f"{index_collections_prefix_for(default_collection)}_"
    variant_length = len(variant_prefix) + INDEX_DIGEST_LENGTH
    return [
        collection
        for collection in await vector_store.list_collections()
        if collection == default_collection
        or (collection.startswith(variant_prefix) and len(collection) == variant_length)
    ]


def _stored_index_info(
    knowledge_base_id: str,
    target: VectorStoreTarget,
    collection: VectorCollection,
    *,
    is_default_collection: bool,
    is_default_model: bool,
) -> IndexInfo | None:
    manifest = collection.manifest
    fallback_index_id = DEFAULT_INDEX_ID if is_default_collection else None
    index_id = manifest.index_id if manifest else fallback_index_id
    if index_id is None:
        return None
    return IndexInfo(
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        is_default=index_id == DEFAULT_INDEX_ID and is_default_model,
        vector_store_connection_id=target.connection_id,
        vector_store_name=target.display_name,
        vector_store_type=target.infrastructure_type,
        in_default_vector_store=target.is_active,
        # Ingestion writes the manifest last and marks it while it writes; queries refuse both.
        status=IndexStatus.READY if manifest and not manifest.building else IndexStatus.BUILDING,
        chunker=manifest.chunking.chunker if manifest else None,
        chunking=manifest.chunking if manifest else None,
        options=manifest.options if manifest else IndexOptions(),
        chunks=collection.chunk_count,
        average_chunk_characters=(
            manifest.last_report.average_chunk_characters
            if manifest and manifest.last_report
            else None
        ),
        embedding_model=manifest.embedding_model if manifest else None,
        embedding_provider_type=manifest.embedding_provider_type if manifest else None,
        embedding_dimensions=manifest.embedding_dimensions if manifest else None,
        vector_footprint=(
            estimated_footprint(
                chunks=collection.chunk_count,
                dimensions=manifest.embedding_dimensions,
                quantization=manifest.options.quantization,
            )
            if manifest
            else None
        ),
        last_ingested_at=manifest.last_ingested_at if manifest else None,
    )


def _with_build_state(
    stored: IndexInfo | None,
    build: IndexBuild,
    target: VectorStoreTarget,
    *,
    is_default_model: bool,
) -> IndexInfo:
    if (
        build.status is IndexStatus.FAILED
        and stored is not None
        and stored.status is IndexStatus.READY
    ):
        # A failed rebuild leaves the old index in place, and a later ingest clears the error.
        was_ingested_since = (
            stored.last_ingested_at is not None and stored.last_ingested_at > build.started_at
        )
        return stored if was_ingested_since else stored.model_copy(update={"error": build.error})
    base = stored or IndexInfo(
        knowledge_base_id=build.knowledge_base_id,
        index_id=build.index_id,
        is_default=build.index_id == DEFAULT_INDEX_ID and is_default_model,
        status=build.status,
        vector_store_connection_id=target.connection_id,
        vector_store_name=target.display_name,
        vector_store_type=target.infrastructure_type,
        in_default_vector_store=target.is_active,
        embedding_model=build.embedding_model,
    )
    return base.model_copy(
        update={
            "status": build.status,
            "chunker": build.chunking.chunker,
            "chunking": build.chunking,
            "options": build.options,
            "progress": build.progress,
            "error": build.error,
        }
    )


def _index_order(index: IndexInfo) -> tuple[bool, str]:
    return (not index.is_default, index.index_id)


async def _stored_indexes_by_id(
    knowledge_base_id: str,
    target: VectorStoreTarget,
    embedding_model: str,
    *,
    is_default_model: bool,
) -> dict[str, IndexInfo]:
    default_collection = collection_name_for(knowledge_base_id, embedding_model)
    stored_by_index_id: dict[str, IndexInfo] = {}
    for collection in await _index_collections(target.store, knowledge_base_id, embedding_model):
        described_collection = await target.store.describe_collection(collection)
        if described_collection is None:
            continue
        manifest = described_collection.manifest
        # The prefix can be cut inside the digest of the model, so it can match another model.
        if manifest is not None and manifest.embedding_model != embedding_model:
            continue
        stored = _stored_index_info(
            knowledge_base_id,
            target,
            described_collection,
            is_default_collection=collection == default_collection,
            is_default_model=is_default_model,
        )
        if stored is not None:
            stored_by_index_id[stored.index_id] = stored
    return stored_by_index_id


async def list_indexes(
    knowledge_base_id: str,
    target: VectorStoreTarget,
    embedding_model: str,
    registry: IndexBuildRegistry,
    *,
    default_embedding_model: str | None,
) -> list[IndexInfo]:
    """The indexes of one embedding model; `default` is the default only for the default model."""
    is_default_model = embedding_model == default_embedding_model
    # Read before the store: a build that ends during that read is in neither of the two.
    unsettled_builds = [
        build.model_copy()
        for build in registry.builds_for(knowledge_base_id, embedding_model, target.connection_id)
        if build.status is not IndexStatus.READY
    ]
    stored_by_index_id = await _stored_indexes_by_id(
        knowledge_base_id, target, embedding_model, is_default_model=is_default_model
    )
    indexes_by_id = dict(stored_by_index_id)
    for build in unsettled_builds:
        indexes_by_id[build.index_id] = _with_build_state(
            stored_by_index_id.get(build.index_id),
            build,
            target,
            is_default_model=is_default_model,
        )
    return sorted(indexes_by_id.values(), key=_index_order)


def _default_embedding_model_in(
    target: VectorStoreTarget, default_index: DefaultIndexCandidate | None
) -> str | None:
    holds_default = (
        default_index is not None
        and default_index.vector_store_connection_id == target.connection_id
    )
    return default_index.embedding_model if default_index and holds_default else None


async def list_indexes_in_every_store(
    knowledge_base_id: str,
    targets: Sequence[VectorStoreTarget],
    embedding_model: str,
    registry: IndexBuildRegistry,
    *,
    defaults: DefaultIndexes,
    current_embedding_model: str,
) -> list[IndexInfo]:
    default_index = await defaults.chosen(
        knowledge_base_id, targets, current_embedding_model=current_embedding_model
    )
    return [
        index
        for target in targets
        for index in await list_indexes(
            knowledge_base_id,
            target,
            embedding_model,
            registry,
            default_embedding_model=_default_embedding_model_in(target, default_index),
        )
    ]


async def _stored_embedding_models(knowledge_base_id: str, vector_store: VectorStore) -> set[str]:
    knowledge_base_prefix = f"{collection_name_prefix_for(knowledge_base_id)}_"
    embedding_models: set[str] = set()
    for collection in await vector_store.list_collections():
        if not collection.startswith(knowledge_base_prefix):
            continue
        described_collection = await vector_store.describe_collection(collection)
        manifest = described_collection.manifest if described_collection else None
        # The prefix is cut to fit the name length, so only the exact name proves the owner.
        if manifest and collection == collection_name_for(
            knowledge_base_id, manifest.embedding_model, manifest.index_id
        ):
            embedding_models.add(manifest.embedding_model)
    return embedding_models


async def list_indexes_of_every_embedding_model(
    knowledge_base_id: str,
    targets: Sequence[VectorStoreTarget],
    registry: IndexBuildRegistry,
    *,
    defaults: DefaultIndexes,
    current_embedding_model: str,
) -> list[IndexInfo]:
    default_index = await defaults.chosen(
        knowledge_base_id, targets, current_embedding_model=current_embedding_model
    )
    indexes: list[IndexInfo] = []
    for target in targets:
        default_embedding_model = _default_embedding_model_in(target, default_index)
        for embedding_model in sorted(
            await _stored_embedding_models(knowledge_base_id, target.store)
            | registry.embedding_models_for(knowledge_base_id, target.connection_id)
        ):
            indexes.extend(
                index.model_copy(
                    update={
                        "uses_current_embedding_model": embedding_model == current_embedding_model
                    }
                )
                for index in await list_indexes(
                    knowledge_base_id,
                    target,
                    embedding_model,
                    registry,
                    default_embedding_model=default_embedding_model,
                )
            )
    return indexes


async def with_entity_graphs(
    indexes: Sequence[IndexInfo],
    targets: Sequence[VectorStoreTarget],
    entity_graphs: EntityGraphs,
) -> list[IndexInfo]:
    """Each ready index with the state of its entity graph."""
    target_by_connection_id = {target.connection_id: target for target in targets}
    return [
        index.model_copy(
            update={
                "entity_graph": await entity_graphs.summary(
                    IndexLocation.in_target(
                        target_by_connection_id[index.vector_store_connection_id],
                        knowledge_base_id=index.knowledge_base_id,
                        index_id=index.index_id,
                        embedding_model=index.embedding_model,
                    )
                )
            }
        )
        if index.status is IndexStatus.READY and index.embedding_model is not None
        else index
        for index in indexes
    ]


async def _run_build(
    build: IndexBuild,
    pipeline: IngestionPipeline,
    tables: KnowledgeBaseTables,
    batching: IndexBuildBatching,
    leases: ClientLeases,
    *,
    use_provider_batch: bool,
) -> None:
    async with leases:
        await _build_index(build, pipeline, tables, batching, use_provider_batch=use_provider_batch)


async def _build_index(
    build: IndexBuild,
    pipeline: IngestionPipeline,
    tables: KnowledgeBaseTables,
    batching: IndexBuildBatching,
    *,
    use_provider_batch: bool,
) -> None:
    keeps_pending_row = False
    progress = partial(_record_build_progress, build)
    try:
        if use_provider_batch:
            await _save_pending_build(build, batching)
            await _wait_for_provider_batch(build, pipeline, tables, batching, progress)
        await run_ingestion(
            pipeline,
            build.knowledge_base_id,
            chunking=build.chunking,
            options=build.options,
            index_id=build.index_id,
            rebuild=True,
            tables=tables,
            progress=progress,
            use_provider_batch=use_provider_batch,
            stop_requested=batching.stop_requested,
        )
        build.status = IndexStatus.READY
    except IngestionInterruptedError:
        keeps_pending_row = True
        build.status = IndexStatus.FAILED
        build.error = INTERRUPTED_BUILD_FAILURE
        logger.info(
            "index_build_interrupted",
            knowledge_base_id=build.knowledge_base_id,
            index_id=build.index_id,
        )
    except (RagSdkError, AppDatabaseError) as error:
        build.status = IndexStatus.FAILED
        build.error = str(error)
        logger.exception(
            "index_build_failed",
            knowledge_base_id=build.knowledge_base_id,
            index_id=build.index_id,
        )
    finally:
        # An unexpected error must still settle the build, or it blocks later builds with 409.
        if build.status is IndexStatus.BUILDING:
            build.status = IndexStatus.FAILED
            build.error = build.error or UNEXPECTED_BUILD_FAILURE
        build.progress = None
        build.finished_at = datetime.now(UTC)
    if use_provider_batch and not keeps_pending_row:
        await _forget_pending_build(build, batching)
    if build.status is IndexStatus.READY and build.index_id == DEFAULT_INDEX_ID:
        await _record_default_index(build, batching)


async def _record_default_index(build: IndexBuild, batching: IndexBuildBatching) -> None:
    try:
        await DefaultIndexes(open_app_database=batching.open_app_database).record(
            build.knowledge_base_id, build.vector_store_connection_id, build.embedding_model
        )
    except RECORD_STORE_FAILURES:
        logger.exception(
            "default_index_record_failed",
            knowledge_base_id=build.knowledge_base_id,
            embedding_model=build.embedding_model,
        )


# The provider batch can take hours, so the wait holds no lock and leaves the live index in place;
# the ingest that follows takes the lock, deletes the old collection and reads the finished batch.
async def _wait_for_provider_batch(
    build: IndexBuild,
    pipeline: IngestionPipeline,
    tables: KnowledgeBaseTables,
    batching: IndexBuildBatching,
    progress: ProgressListener,
) -> None:
    request = IngestionRequest(
        knowledge_base_id=build.knowledge_base_id,
        index_id=build.index_id,
        chunking=build.chunking,
        options=build.options,
        rebuild=True,
        use_provider_batch=True,
    )
    await pipeline.ensure_parses(request, progress=progress, stop_requested=batching.stop_requested)
    async with ingest_lock_for(build.knowledge_base_id):
        await tables.prepare(build.knowledge_base_id, progress)
    await pipeline.wait_for_provider_batch(
        request, progress=progress, stop_requested=batching.stop_requested
    )


# Saved before any paid call, so a restart resumes the build instead of paying again.
async def _save_pending_build(build: IndexBuild, batching: IndexBuildBatching) -> None:
    async with batching.open_app_database() as app_database:
        await app_database.index_builds.save_pending(
            PendingIndexBuild(
                knowledge_base_id=build.knowledge_base_id,
                index_id=build.index_id,
                embedding_model=build.embedding_model,
                embedding_connection_id=batching.embedding_connection_id,
                chunking=build.chunking,
                options=build.options,
                started_at=build.started_at,
            )
        )


async def _forget_pending_build(build: IndexBuild, batching: IndexBuildBatching) -> None:
    try:
        async with batching.open_app_database() as app_database:
            await app_database.index_builds.delete_pending(
                build.knowledge_base_id, build.embedding_model, build.index_id
            )
    except AppDatabaseError:
        logger.exception(
            "pending_index_build_cleanup_failed",
            knowledge_base_id=build.knowledge_base_id,
            index_id=build.index_id,
        )


def start_index_build(
    knowledge_base_id: str,
    request: IndexBuildRequest,
    pipeline: IngestionPipeline,
    registry: IndexBuildRegistry,
    tables: KnowledgeBaseTables,
    batching: IndexBuildBatching,
    *,
    target: VectorStoreTarget,
    leases: ClientLeases,
    has_default_index: bool,
) -> IndexBuild:
    if request.replace_default and not target.is_active:
        raise VectorStoreNotDefaultError(connection_id=target.connection_id)
    pipeline.ensure_can_build(request.chunking, request.options)
    embedding_model = pipeline.embedding_model_name
    ensure_embedding_dimensions_supported(embedding_model, request.options.embedding_dimensions)
    is_first_index = not has_default_index and not registry.is_building_default(knowledge_base_id)
    builds_default = request.replace_default or is_first_index
    index_id = (
        DEFAULT_INDEX_ID if builds_default else index_id_for(request.chunking, request.options)
    )
    # The build key leaves the store out, so one index id builds in one store at a time.
    if registry.is_building(knowledge_base_id, embedding_model, index_id):
        raise IndexBuildInProgressError(knowledge_base_id=knowledge_base_id, index_id=index_id)
    build = IndexBuild(
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        embedding_model=embedding_model,
        vector_store_connection_id=target.connection_id,
        chunking=request.chunking,
        options=request.options,
    )
    # A pending build resumes into the active store after a restart, so only it batches.
    use_provider_batch = pipeline.supports_provider_batch and target.is_active
    registry.track(
        build,
        _run_build(
            build,
            pipeline,
            tables,
            batching,
            leases.fork(),
            use_provider_batch=use_provider_batch,
        ),
    )
    logger.info(
        "index_build_started",
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        chunker=str(request.chunking.chunker),
        vector_store_connection_id=target.connection_id,
        use_provider_batch=use_provider_batch,
    )
    return build


async def has_any_default_index(knowledge_base_id: str, targets: VectorStoreTargets) -> bool:
    """Whether a default may exist: a store that does not answer may hold it, so it counts."""
    for target in await targets.every_target():
        if await default_index_candidates(knowledge_base_id, target):
            return True
    return bool(await targets.unreachable_connection_ids())


async def delete_index(
    knowledge_base_id: str,
    index_id: str,
    target: VectorStoreTarget,
    lexical_store: LexicalStore,
    embedding_model: str,
    registry: IndexBuildRegistry,
    entity_graphs: EntityGraphs,
) -> None:
    if index_id == DEFAULT_INDEX_ID:
        raise DefaultIndexDeletionError(knowledge_base_id=knowledge_base_id)
    build = registry.get(knowledge_base_id, embedding_model, index_id)
    build_in_target = build is not None and build.vector_store_connection_id == target.connection_id
    if build_in_target and registry.is_building(knowledge_base_id, embedding_model, index_id):
        raise IndexBuildInProgressError(knowledge_base_id=knowledge_base_id, index_id=index_id)
    collection = collection_name_for(knowledge_base_id, embedding_model, index_id)
    with (
        entity_graphs.index_change(knowledge_base_id),
        registry.reserved(knowledge_base_id, embedding_model, index_id),
    ):
        has_collection = await target.store.describe_collection(collection) is not None
        if not has_collection and not build_in_target:
            raise UnknownIndexError(knowledge_base_id=knowledge_base_id, index_id=index_id)
        if has_collection:
            await target.store.delete_collection(collection)
        await lexical_store.delete_collection(target.lexical_collection_for(collection))
        await entity_graphs.follow_delete(
            IndexLocation.in_target(
                target,
                knowledge_base_id=knowledge_base_id,
                index_id=index_id,
                embedding_model=embedding_model,
            )
        )
        if build_in_target:
            registry.forget(knowledge_base_id, embedding_model, index_id)
    logger.info(
        "index_deleted",
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        vector_store_connection_id=target.connection_id,
    )


async def make_default_index(
    knowledge_base_id: str,
    index_id: str,
    target: VectorStoreTarget,
    lexical_store: LexicalStore,
    embedding_model: str,
    registry: IndexBuildRegistry,
    entity_graphs: EntityGraphs,
    *,
    defaults: DefaultIndexes,
    every_target: Sequence[VectorStoreTarget],
    current_embedding_model: str,
) -> None:
    """The index becomes the default of its knowledge base, in its own store and with its model."""
    async with ingest_lock_for(knowledge_base_id):
        if registry.is_building_any(knowledge_base_id):
            raise IndexBuildInProgressError(knowledge_base_id=knowledge_base_id, index_id=index_id)
        if index_id == DEFAULT_INDEX_ID:
            await _ensure_default_index_of_model(
                knowledge_base_id,
                target,
                embedding_model,
                await defaults.chosen(
                    knowledge_base_id,
                    every_target,
                    current_embedding_model=current_embedding_model,
                ),
            )
        else:
            # A cancel between the copies would leave the vector index and its lexical copy apart.
            with entity_graphs.index_change(knowledge_base_id):
                await finish_before_cancel(
                    _swap_default_index(
                        knowledge_base_id,
                        index_id,
                        target,
                        lexical_store,
                        embedding_model,
                        entity_graphs,
                    )
                )
        await defaults.record(knowledge_base_id, target.connection_id, embedding_model)
    registry.forget(knowledge_base_id, embedding_model, index_id)
    logger.info(
        "index_made_default",
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        embedding_model=embedding_model,
    )


# A `default` index of another model or store needs no copy: recording it makes it the default.
async def _ensure_default_index_of_model(
    knowledge_base_id: str,
    target: VectorStoreTarget,
    embedding_model: str,
    default_index: DefaultIndexCandidate | None,
) -> None:
    is_already_default = (
        default_index is not None
        and default_index.vector_store_connection_id == target.connection_id
        and default_index.embedding_model == embedding_model
    )
    if is_already_default:
        raise IndexAlreadyDefaultError(knowledge_base_id=knowledge_base_id)
    manifest = await target.store.read_manifest(
        collection_name_for(knowledge_base_id, embedding_model)
    )
    if manifest is None or manifest.building:
        raise UnknownIndexError(knowledge_base_id=knowledge_base_id, index_id=DEFAULT_INDEX_ID)


async def _swap_default_index(
    knowledge_base_id: str,
    index_id: str,
    target: VectorStoreTarget,
    lexical_store: LexicalStore,
    embedding_model: str,
    entity_graphs: EntityGraphs,
) -> None:
    vector_store = target.store
    promoted_index = IndexLocation.in_target(
        target,
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        embedding_model=embedding_model,
    )
    default_index = replace(promoted_index, index_id=DEFAULT_INDEX_ID)
    lexical_name = target.lexical_collection_for
    promoted_collection = collection_name_for(knowledge_base_id, embedding_model, index_id)
    promoted = await vector_store.describe_collection(promoted_collection)
    if promoted is None or promoted.manifest is None:
        raise UnknownIndexError(knowledge_base_id=knowledge_base_id, index_id=index_id)
    default_collection = collection_name_for(knowledge_base_id, embedding_model)
    current_default = await vector_store.describe_collection(default_collection)
    if current_default is not None and current_default.manifest is not None:
        demoted_index_id = index_id_for(
            current_default.manifest.chunking, current_default.manifest.options
        )
        # The same index as the promoted one needs no copy: it is about to become the default.
        if demoted_index_id != index_id:
            demoted_collection = collection_name_for(
                knowledge_base_id, embedding_model, demoted_index_id
            )
            await vector_store.copy_collection(
                CollectionCopyRequest(
                    source=default_collection,
                    target=demoted_collection,
                    index_id=demoted_index_id,
                )
            )
            await _copy_lexical_collection(
                lexical_store, lexical_name(default_collection), lexical_name(demoted_collection)
            )
            await entity_graphs.follow_copy(
                default_index, replace(promoted_index, index_id=demoted_index_id)
            )
    await vector_store.copy_collection(
        CollectionCopyRequest(
            source=promoted_collection, target=default_collection, index_id=DEFAULT_INDEX_ID
        )
    )
    await _copy_lexical_collection(
        lexical_store, lexical_name(promoted_collection), lexical_name(default_collection)
    )
    await entity_graphs.follow_copy(promoted_index, default_index)
    await vector_store.delete_collection(promoted_collection)
    await lexical_store.delete_collection(lexical_name(promoted_collection))
    await entity_graphs.follow_delete(promoted_index)


# A lexical collection missing at the source leaves none at the target either: the next ingest
# then finds the lexical store out of step with the vector store and rebuilds the index.
async def _copy_lexical_collection(lexical_store: LexicalStore, source: str, target: str) -> None:
    if await lexical_store.describe_collection(source) is None:
        await lexical_store.delete_collection(target)
        return
    await lexical_store.copy_collection(LexicalCopyRequest(source=source, target=target))
