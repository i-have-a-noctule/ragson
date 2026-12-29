import asyncio
from collections.abc import Collection, Iterator, Sequence
from contextlib import contextmanager
from functools import partial

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.entity_graphs.builder import EntityGraphBuilder, EntityGraphBuildRequest
from ragson_sdk.entity_graphs.errors import EntityGraphStoppedError
from ragson_sdk.entity_graphs.extraction import (
    MODEL_CALLS_PER_CHUNK,
    EntityExtractor,
    extraction_source_of,
)
from ragson_sdk.entity_graphs.normalization import cleaned_extraction
from ragson_sdk.entity_graphs.schemas import ExtractionSource
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import EntityGraphCopyRequest
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import EntityGraphNames, entity_graph_names_for
from ragson_sdk.vector_stores.schemas import (
    ChunkFetchRequest,
    CollectionCopyRequest,
    CollectionManifest,
)
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.entity_graphs.errors import (
    EntityExtractionIncompleteError,
    EntityGraphBuildInProgressError,
    EntityGraphStoreMissingError,
    IndexChangingError,
)
from ragson_server.application.entity_graphs.extractions import AppDatabaseExtractionCache
from ragson_server.application.entity_graphs.registry import (
    EntityGraphBuild,
    EntityGraphRegistry,
    IndexSources,
)
from ragson_server.application.entity_graphs.schemas import (
    EntityGraphBatch,
    EntityGraphExtractor,
    EntityGraphInfo,
    EntityGraphModels,
    EntityGraphStatus,
    EntityGraphSummary,
    ExtractionReceipt,
    ExtractionSubmission,
    IndexLocation,
    RejectedExtraction,
)
from ragson_server.application.indexes.errors import UnknownIndexError
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.knowledge_bases.service import ingest_lock_for
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import EntityGraphRecord
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

AGENT_EXTRACTOR = "agent"
MAXIMUM_BATCH_CHARACTERS = 40_000
UNKNOWN_CHUNK_REASON = "this chunk is not in the index any more"
INTERRUPTED_BUILD_FAILURE = (
    "the entity graph build stopped with the server; the saved facts stay, so build it again"
)
UNEXPECTED_BUILD_FAILURE = (
    "the entity graph build stopped by an unexpected error; see the server logs"
)


def index_version_of(manifest: CollectionManifest) -> str:
    """Changes when the chunks of an index can change, and survives a copy of the index."""
    return manifest.source_fingerprint or manifest.last_ingested_at.isoformat()


class EntityGraphs:
    """The optional entity graph of each index: its state, its extractions and its builds."""

    def __init__(
        self,
        *,
        open_app_database: AppDatabaseOpener,
        registry: EntityGraphRegistry,
        graph_store: GraphStore | None,
        graph_store_connection_id: str | None,
        tracing: TracingRuntime,
    ) -> None:
        self._open_app_database = open_app_database
        self._registry = registry
        self._graph_store = graph_store
        self._graph_store_connection_id = graph_store_connection_id
        self._tracing = tracing

    async def summary(self, index: IndexLocation) -> EntityGraphSummary:
        """The state without a read of the chunks, so a listing can ask for every index."""
        was_building = self._is_building(index)
        record = await self._record_of(index)
        manifest = (
            await index.vector_store.read_manifest(index.collection)
            if record is not None and record.index_version is not None
            else None
        )
        return self._summary(index, record, manifest, was_building=was_building)

    async def info(self, index: IndexLocation) -> EntityGraphInfo:
        manifest = await self._ready_manifest(index)
        sources = await self._sources(index, manifest)
        extractors = await self._extractors(sources)
        build = self._registry.build_of(index.names.graph_id)
        was_building = self._is_building(index)
        record = await self._record_of(index)
        summary = self._summary(index, record, manifest, was_building=was_building)
        return EntityGraphInfo(
            status=summary.status,
            entities=summary.entities,
            facts=summary.facts,
            error=summary.error,
            chunks_total=len(sources.by_key),
            chunks_extracted=len(extractors),
            model_calls=MODEL_CALLS_PER_CHUNK * (len(sources.by_key) - len(extractors)),
            extractors=tuple(sorted(set(extractors.values()))),
            progress=build.progress if build else None,
        )

    async def start_build(
        self,
        index: IndexLocation,
        extractor: EntityGraphExtractor,
        models: EntityGraphModels,
        leases: ClientLeases,
        stop_requested: asyncio.Event,
    ) -> None:
        graph_store = self._required_graph_store()
        manifest = await self._ready_manifest(index)
        sources = await self._sources(index, manifest)
        missing_chunks = len(sources.by_key) - len(await self._extractors(sources))
        extracts_with_model = extractor is EntityGraphExtractor.MODEL
        if missing_chunks and not extracts_with_model:
            raise EntityExtractionIncompleteError(
                index_id=index.index_id, missing_chunks=missing_chunks
            )
        embedding_model = await models.embedding_model_of(manifest)
        language_model = await models.extraction_language_model() if extracts_with_model else None
        # A refused build must leave no record, so the check runs before the record and after it.
        self._ensure_can_start(index.knowledge_base_id)
        await self._mark_started(index)
        # No await from here to the track call, or two requests start the same build.
        self._ensure_can_start(index.knowledge_base_id)
        build = EntityGraphBuild(
            graph_id=index.names.graph_id, knowledge_base_id=index.knowledge_base_id
        )
        self._registry.track(
            build,
            self._run_build(
                build,
                index,
                graph_store,
                embedding_model,
                language_model,
                leases.fork(),
                stop_requested,
            ),
        )
        logger.info(
            "entity_graph_build_started",
            knowledge_base_id=index.knowledge_base_id,
            index_id=index.index_id,
            extractor=extractor,
            missing_chunks=missing_chunks,
        )

    async def reserve_batch(self, index: IndexLocation, size: int) -> EntityGraphBatch:
        self._required_graph_store()
        # A model build extracts the same free chunks, so a batch would be paid for twice.
        self.ensure_not_building(index.knowledge_base_id)
        sources = await self._sources(index, await self._ready_manifest(index))
        graph_id = index.names.graph_id
        async with self._registry.batch_lock(graph_id):
            extracted = await self._extractors(sources)
            missing = [source for key, source in sources.by_key.items() if key not in extracted]
            reserved = self._registry.reserved_keys(graph_id)
            chunks = _batch_of(
                [source for source in missing if source.chunk_key not in reserved], size
            )
            batch_id = (
                self._registry.reserve(graph_id, [chunk.chunk_key for chunk in chunks])
                if chunks
                else None
            )
        if chunks:
            await self._mark_started(index)
        return EntityGraphBatch(
            batch_id=batch_id,
            chunks=chunks,
            remaining=len(missing),
            reserved_elsewhere=sum(source.chunk_key in reserved for source in missing),
        )

    async def save_extractions(
        self, index: IndexLocation, submission: ExtractionSubmission
    ) -> ExtractionReceipt:
        """Saves each chunk of the index, even when its reservation is over: the work is done."""
        sources = await self._sources(index, await self._ready_manifest(index))
        graph_id = index.names.graph_id
        cache = AppDatabaseExtractionCache(open_app_database=self._open_app_database)
        known = [
            extraction
            for extraction in submission.extractions
            if extraction.chunk_key in sources.by_key
        ]
        async with self._registry.batch_lock(graph_id):
            for extraction in known:
                await cache.save(
                    cleaned_extraction(
                        extraction.chunk_key,
                        entities=extraction.entities,
                        facts=[list(fact) for fact in extraction.facts],
                    ),
                    extractor=AGENT_EXTRACTOR,
                )
            self._registry.release(graph_id, submission.batch_id)
            extracted = await self._extractors(sources)
        return ExtractionReceipt(
            saved=len(known),
            rejected=tuple(
                RejectedExtraction(chunk_key=extraction.chunk_key, reason=UNKNOWN_CHUNK_REASON)
                for extraction in submission.extractions
                if extraction.chunk_key not in sources.by_key
            ),
            remaining=len(sources.by_key) - len(extracted),
        )

    async def delete(self, index: IndexLocation) -> None:
        """Deletes the graph. The saved extractions stay, so a new build is free."""
        self.ensure_not_building(index.knowledge_base_id)
        await self._delete_graph(index)

    def _ensure_can_start(self, knowledge_base_id: str) -> None:
        self.ensure_not_building(knowledge_base_id)
        if self._registry.is_index_changing(knowledge_base_id):
            raise IndexChangingError(knowledge_base_id=knowledge_base_id)

    @contextmanager
    def index_change(self, knowledge_base_id: str) -> Iterator[None]:
        """Refuses the change while a graph builds, and a graph build during the change."""
        self.ensure_not_building(knowledge_base_id)
        with self._registry.index_change(knowledge_base_id):
            yield

    def is_building(self, knowledge_base_id: str) -> bool:
        return self._registry.is_building_any(knowledge_base_id)

    def ensure_not_building(self, knowledge_base_id: str) -> None:
        if self.is_building(knowledge_base_id):
            raise EntityGraphBuildInProgressError(knowledge_base_id=knowledge_base_id)

    async def follow_copy(self, source: IndexLocation, target: IndexLocation) -> None:
        """The graph goes with a copied index. A failure leaves the copy without a graph."""
        try:
            await self._copy(source, target)
        except (RagSdkError, AppDatabaseError):
            logger.exception(
                "entity_graph_copy_failed",
                knowledge_base_id=source.knowledge_base_id,
                source_index_id=source.index_id,
                target_index_id=target.index_id,
            )
            await self.follow_delete(target)

    async def follow_delete(self, index: IndexLocation) -> None:
        """The graph goes with a deleted index. The next boot retries what fails here."""
        try:
            await self._delete_graph(index)
        except (RagSdkError, AppDatabaseError):
            logger.exception(
                "entity_graph_delete_failed",
                knowledge_base_id=index.knowledge_base_id,
                index_id=index.index_id,
            )

    async def delete_knowledge_base(
        self, knowledge_base_id: str, targets: Sequence[VectorStoreTarget]
    ) -> None:
        for index in await self._recorded_indexes(targets):
            if index.knowledge_base_id == knowledge_base_id:
                await self.follow_delete(index)

    async def delete_renamed(self, targets: Sequence[VectorStoreTarget]) -> None:
        """Deletes each graph whose index has another name now, because nothing finds it again."""
        for record, index in await self._recorded_graphs(targets):
            if record.graph_id != index.names.graph_id:
                await self._delete_stored_graph(
                    index.vector_store, entity_graph_names_for(record.graph_id)
                )

    async def prune(
        self, knowledge_base_ids: Collection[str], targets: Sequence[VectorStoreTarget]
    ) -> list[str]:
        """Deletes each graph whose index is gone. A store that does not answer keeps its graphs."""
        pruned_graph_ids: list[str] = []
        for index in await self._recorded_indexes(targets):
            has_index = (
                index.knowledge_base_id in knowledge_base_ids
                and await index.vector_store.read_manifest(index.collection) is not None
            )
            if not has_index:
                await self.follow_delete(index)
                pruned_graph_ids.append(index.names.graph_id)
        return pruned_graph_ids

    def _is_building(self, index: IndexLocation) -> bool:
        build = self._registry.build_of(index.names.graph_id)
        return build is not None and build.is_running

    def _summary(
        self,
        index: IndexLocation,
        record: EntityGraphRecord | None,
        manifest: CollectionManifest | None,
        *,
        was_building: bool,
    ) -> EntityGraphSummary:
        """`was_building` is read before the record: a build that ends during the read has
        already replaced the record, so the read record would show the state before the build."""
        build = self._registry.build_of(index.names.graph_id)
        status = self._stored_status(record, manifest)
        has_failed = build is not None and not build.is_running and build.error is not None
        if was_building:
            status = EntityGraphStatus.BUILDING
        elif has_failed and status is not EntityGraphStatus.READY:
            status = EntityGraphStatus.FAILED
        return EntityGraphSummary(
            status=status,
            entities=record.entities if record else 0,
            facts=record.facts if record else 0,
            error=build.error if build else None,
        )

    def _stored_status(
        self, record: EntityGraphRecord | None, manifest: CollectionManifest | None
    ) -> EntityGraphStatus:
        if record is None:
            return EntityGraphStatus.NOT_BUILT
        if record.index_version is None:
            return EntityGraphStatus.EXTRACTING
        if record.graph_store_connection_id != self._graph_store_connection_id:
            return EntityGraphStatus.NOT_BUILT
        is_current = manifest is not None and record.index_version == index_version_of(manifest)
        return EntityGraphStatus.READY if is_current else EntityGraphStatus.OUT_OF_DATE

    async def _run_build(
        self,
        build: EntityGraphBuild,
        index: IndexLocation,
        graph_store: GraphStore,
        embedding_model: EmbeddingModel,
        language_model: LanguageModel | None,
        leases: ClientLeases,
        stop_requested: asyncio.Event,
    ) -> None:
        async with leases:
            try:
                await self._build_graph(
                    build, index, graph_store, embedding_model, language_model, stop_requested
                )
            except EntityGraphStoppedError:
                build.error = INTERRUPTED_BUILD_FAILURE
            except (RagSdkError, AppDatabaseError, UnknownIndexError) as error:
                build.error = str(error)
                logger.exception(
                    "entity_graph_build_failed",
                    knowledge_base_id=index.knowledge_base_id,
                    index_id=index.index_id,
                )
            except BaseException:
                # An unexpected error must still settle the build, or it blocks every later one.
                build.error = UNEXPECTED_BUILD_FAILURE
                raise
            finally:
                build.is_running = False
                build.progress = None

    async def _build_graph(
        self,
        build: EntityGraphBuild,
        index: IndexLocation,
        graph_store: GraphStore,
        embedding_model: EmbeddingModel,
        language_model: LanguageModel | None,
        stop_requested: asyncio.Event,
    ) -> None:
        progress = partial(_record_progress, build)
        # The lock keeps a new ingestion out while the chunks and their manifest are read together.
        async with ingest_lock_for(index.knowledge_base_id):
            manifest = await self._ready_manifest(index)
            chunks = await index.vector_store.fetch(ChunkFetchRequest(collection=index.collection))
        sources = await run_blocking(BlockingPool.FILES_AND_CPU, _sources_by_key, chunks)
        cache = AppDatabaseExtractionCache(open_app_database=self._open_app_database)
        if language_model is not None:
            await EntityExtractor(
                language_model=language_model, cache=cache, tracing=self._tracing
            ).extract_missing(
                tuple(sources.values()), progress=progress, stop_requested=stop_requested
            )
        size = await EntityGraphBuilder(
            embedding_model=embedding_model,
            vector_store=index.vector_store,
            graph_store=graph_store,
            tracing=self._tracing,
        ).build(
            EntityGraphBuildRequest(
                knowledge_base_id=index.knowledge_base_id,
                index_id=index.index_id,
                names=index.names,
                index_manifest=manifest,
                chunks=chunks,
                extractions=await cache.load(tuple(sources)),
            ),
            before_replace=partial(self._save_record, self._started_record(index)),
            progress=progress,
            stop_requested=stop_requested,
        )
        await self._save_record(
            self._started_record(index).model_copy(
                update={
                    "index_version": index_version_of(manifest),
                    "entities": size.entities,
                    "facts": size.facts,
                }
            )
        )
        logger.info(
            "entity_graph_built",
            knowledge_base_id=index.knowledge_base_id,
            index_id=index.index_id,
            entities=size.entities,
            facts=size.facts,
        )

    async def _copy(self, source: IndexLocation, target: IndexLocation) -> None:
        record = await self._record_of(source)
        is_copyable = (
            record is not None
            and record.index_version is not None
            and record.graph_store_connection_id == self._graph_store_connection_id
        )
        if record is None or self._graph_store is None or not is_copyable:
            await self._delete_graph(target)
            return
        self._registry.forget(target.names.graph_id)
        await self._save_record(self._started_record(target))
        await self._graph_store.copy_entity_graph(
            EntityGraphCopyRequest(
                knowledge_base_id=target.knowledge_base_id,
                source_graph_id=source.names.graph_id,
                target_graph_id=target.names.graph_id,
            )
        )
        # The facts go last, as in a build: their manifest is the version that a search caches.
        for source_collection, target_collection in (
            (source.names.names_collection, target.names.names_collection),
            (source.names.facts_collection, target.names.facts_collection),
        ):
            await target.vector_store.copy_collection(
                CollectionCopyRequest(
                    source=source_collection, target=target_collection, index_id=target.index_id
                )
            )
        await self._save_record(
            record.model_copy(
                update={"graph_id": target.names.graph_id, "index_id": target.index_id}
            )
        )

    async def _delete_graph(self, index: IndexLocation) -> None:
        if await self._record_of(index) is not None:
            await self._delete_stored_graph(index.vector_store, index.names)
        self._registry.forget(index.names.graph_id)

    async def _delete_stored_graph(
        self, vector_store: VectorStore, names: EntityGraphNames
    ) -> None:
        await vector_store.delete_collection(names.facts_collection)
        await vector_store.delete_collection(names.names_collection)
        if self._graph_store is not None:
            await self._graph_store.delete_entity_graph(names.graph_id)
        async with self._open_app_database() as app_database:
            await app_database.entity_graphs.delete_graph(names.graph_id)

    async def _ready_manifest(self, index: IndexLocation) -> CollectionManifest:
        manifest = await index.vector_store.read_manifest(index.collection)
        if manifest is None or manifest.building:
            raise UnknownIndexError(
                knowledge_base_id=index.knowledge_base_id, index_id=index.index_id
            )
        return manifest

    async def _sources(self, index: IndexLocation, manifest: CollectionManifest) -> IndexSources:
        graph_id = index.names.graph_id
        index_version = index_version_of(manifest)
        cached = self._registry.cached_sources(graph_id, index_version)
        if cached is not None:
            return cached
        chunks = await index.vector_store.fetch(ChunkFetchRequest(collection=index.collection))
        sources = IndexSources(
            index_version=index_version,
            by_key=await run_blocking(BlockingPool.FILES_AND_CPU, _sources_by_key, chunks),
        )
        self._registry.keep_sources(graph_id, sources)
        return sources

    async def _extractors(self, sources: IndexSources) -> dict[str, str]:
        async with self._open_app_database() as app_database:
            return await app_database.entity_graphs.load_extractors(tuple(sources.by_key))

    async def _record_of(self, index: IndexLocation) -> EntityGraphRecord | None:
        async with self._open_app_database() as app_database:
            return await app_database.entity_graphs.find_graph(index.names.graph_id)

    async def _recorded_indexes(self, targets: Sequence[VectorStoreTarget]) -> list[IndexLocation]:
        return [index for _, index in await self._recorded_graphs(targets)]

    async def _recorded_graphs(
        self, targets: Sequence[VectorStoreTarget]
    ) -> list[tuple[EntityGraphRecord, IndexLocation]]:
        target_by_connection_id = {target.connection_id: target for target in targets}
        async with self._open_app_database() as app_database:
            records = await app_database.entity_graphs.list_graphs()
        return [
            (
                record,
                IndexLocation.in_target(
                    target_by_connection_id[record.vector_store_connection_id],
                    knowledge_base_id=record.knowledge_base_id,
                    index_id=record.index_id,
                    embedding_model=record.embedding_model,
                ),
            )
            for record in records
            if record.vector_store_connection_id in target_by_connection_id
        ]

    async def _mark_started(self, index: IndexLocation) -> None:
        if await self._record_of(index) is None:
            await self._save_record(self._started_record(index))

    def _started_record(self, index: IndexLocation) -> EntityGraphRecord:
        """No index version: the graph is not complete, so no search may use it."""
        return EntityGraphRecord(
            graph_id=index.names.graph_id,
            knowledge_base_id=index.knowledge_base_id,
            index_id=index.index_id,
            embedding_model=index.embedding_model,
            vector_store_connection_id=index.vector_store_connection_id,
            graph_store_connection_id=self._graph_store_connection_id,
        )

    async def _save_record(self, record: EntityGraphRecord) -> None:
        async with self._open_app_database() as app_database:
            await app_database.entity_graphs.save_graph(record)

    def _required_graph_store(self) -> GraphStore:
        if self._graph_store is None:
            raise EntityGraphStoreMissingError
        return self._graph_store


def _record_progress(build: EntityGraphBuild, update: ProgressUpdate) -> None:
    build.progress = update


def _sources_by_key(chunks: Sequence[Chunk]) -> dict[str, ExtractionSource]:
    ordered_chunks = sorted(chunks, key=lambda chunk: (chunk.concept_path, chunk.ordinal))
    return {source.chunk_key: source for source in map(extraction_source_of, ordered_chunks)}


def _batch_of(sources: Sequence[ExtractionSource], size: int) -> tuple[ExtractionSource, ...]:
    """At least one chunk, and no more text than one agent turn can hold."""
    batch: list[ExtractionSource] = []
    characters = 0
    for source in sources[:size]:
        characters += len(source.text)
        if batch and characters > MAXIMUM_BATCH_CHARACTERS:
            break
        batch.append(source)
    return tuple(batch)
