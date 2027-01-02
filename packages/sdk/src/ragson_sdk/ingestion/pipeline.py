import asyncio
from collections.abc import Callable, Sequence
from contextlib import AbstractAsyncContextManager, aclosing, nullcontext
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from time import monotonic

from ragson_sdk.chunking.factory import build_chunker_router
from ragson_sdk.chunking.routing import ChunkerRouter
from ragson_sdk.chunking.schemas import (
    ChunkContextMode,
    ChunkerName,
    ChunkingConfig,
    ChunkingRequest,
    ChunkingResult,
)
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.latency import MILLISECONDS_PER_SECOND
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel, uniform_dimensions
from ragson_sdk.embeddings.errors import EmbeddingError, LateChunkingUnsupportedError
from ragson_sdk.embeddings.schemas import (
    EmbeddingRequest,
    EmbeddingResult,
    EmbeddingVector,
    PassagesEmbeddingRequest,
)
from ragson_sdk.embeddings.shortening import shortened
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import (
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphPruneRequest,
)
from ragson_sdk.ingestion.checkpoints import (
    EmbeddingBatchCheckpoints,
    InMemoryEmbeddingBatchCheckpoints,
)
from ragson_sdk.ingestion.chunk_contexts import ChunkContextWriter
from ragson_sdk.ingestion.embedding_window import embedded_ahead
from ragson_sdk.ingestion.errors import (
    ChunkContextModelMissingError,
    EmbeddingDimensionsChangedError,
    EmbeddingModelMismatchError,
    raise_if_stop_requested,
)
from ragson_sdk.ingestion.fingerprint import source_fingerprint
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.late_chunking import documents_of, with_document_hashes
from ragson_sdk.ingestion.parse_variants import KnowledgeBaseParseOnly, ParseVariants
from ragson_sdk.ingestion.provider_batch_embedding import ProviderBatchEmbedding
from ragson_sdk.ingestion.schemas import (
    INGESTION_STEP_CHUNKING,
    INGESTION_STEP_EMBEDDING,
    INGESTION_STEP_LINKING,
    ChunkDiff,
    ContextualChunking,
    EmbeddedChunks,
    GraphSyncReport,
    IngestionConfig,
    IngestionReport,
    IngestionRequest,
    PreparedChunking,
    SourceFingerprint,
)
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource, KnowledgeBundle
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalCollectionManifest,
    LexicalCopyRequest,
    LexicalDeletionRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.tracing.schemas import ObservationUpdate, RootObservationRequest, SpanRequest
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, IncompleteCollectionError
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_sdk.vector_stores.schemas import (
    CURRENT_RECORD_FORMAT_VERSION,
    ChunkDeletionRequest,
    ChunkFetchRequest,
    CollectionCopyRequest,
    CollectionManifest,
    VectorCollection,
    VectorUpsertRequest,
)

logger = get_logger(__name__)

READABLE_WITHIN_SECONDS = 60.0
READABLE_POLL_SECONDS = 2.0


def average_chunk_characters(chunks: Sequence[Chunk]) -> float:
    if not chunks:
        return 0.0
    return sum(len(chunk.text) for chunk in chunks) / len(chunks)


def _stored_dimensions(existing: VectorCollection | None) -> int | None:
    if existing is None or existing.manifest is None:
        return None
    return existing.manifest.embedding_dimensions


def _resolved_options(request: IngestionRequest, existing: VectorCollection | None) -> IndexOptions:
    if request.options is not None:
        return request.options
    if existing is not None and existing.manifest is not None:
        return existing.manifest.options
    return IndexOptions()


def _stored_context_models(existing: VectorCollection | None) -> tuple[str, ...]:
    if existing is None or existing.manifest is None:
        return ()
    return existing.manifest.chunk_context_models


def _duration_milliseconds_since(started: datetime) -> float:
    return (datetime.now(UTC) - started).total_seconds() * MILLISECONDS_PER_SECOND


# A frontmatter edit keeps the text hash, so the stored concept attributes are compared too.
def _differs(stored_chunk: Chunk | None, fresh_chunk: Chunk) -> bool:
    return (
        stored_chunk is None
        or stored_chunk.content_hash != fresh_chunk.content_hash
        or stored_chunk.concept != fresh_chunk.concept
    )


def _diffed(
    chunking_results: Sequence[ChunkingResult],
    stored: Sequence[Chunk],
    *,
    rewrites_every_chunk: bool,
    rewrites_whole_documents: bool,
) -> ChunkDiff:
    fresh_chunks = tuple(chunk for result in chunking_results for chunk in result.chunks)
    stored_chunks = {chunk.chunk_id: chunk for chunk in stored}
    changed_chunks = tuple(
        chunk
        for chunk in fresh_chunks
        if rewrites_every_chunk or _differs(stored_chunks.get(chunk.chunk_id), chunk)
    )
    if rewrites_whole_documents:
        # A sync that stopped inside a document left it half written.
        changed_paths = {chunk.concept_path for chunk in changed_chunks}
        changed_chunks = tuple(
            chunk for chunk in fresh_chunks if chunk.concept_path in changed_paths
        )
    fresh_chunk_ids = {chunk.chunk_id for chunk in fresh_chunks}
    return ChunkDiff(
        fresh_chunks=fresh_chunks,
        changed_chunks=changed_chunks,
        stale_chunk_ids=tuple(sorted(set(stored_chunks) - fresh_chunk_ids)),
        usage=summed_usage(result.usage for result in chunking_results),
    )


def _has_outdated_record_format(existing: VectorCollection | None) -> bool:
    return (
        existing is not None
        and existing.manifest is not None
        and not existing.manifest.has_current_record_format
    )


def _last_report_if_unchanged(
    existing: VectorCollection | None, fingerprint: SourceFingerprint, *, now: datetime
) -> IngestionReport | None:
    manifest = existing.manifest if existing is not None else None
    if manifest is None:
        return None
    fingerprint_expired = (
        manifest.source_fingerprint_expires_at is not None
        and manifest.source_fingerprint_expires_at <= now
    )
    is_unchanged = (
        manifest.has_current_record_format
        and manifest.source_fingerprint == fingerprint.digest
        and not fingerprint_expired
    )
    return manifest.last_report if is_unchanged else None


def _requires_rebuild(request: IngestionRequest, existing: VectorCollection | None) -> bool:
    is_legacy_collection = (
        existing is not None and existing.manifest is None and existing.chunk_count > 0
    )
    return request.rebuild or is_legacy_collection


def _lexical_in_sync(
    existing: VectorCollection | None,
    lexical_collection: LexicalCollection | None,
    language: TextLanguage,
) -> bool:
    if existing is None or existing.manifest is None:
        return lexical_collection is None
    return (
        lexical_collection is not None
        and lexical_collection.manifest is not None
        and lexical_collection.manifest.last_ingested_at == existing.manifest.last_ingested_at
        and lexical_collection.manifest.language is language
    )


@dataclass(frozen=True)
class _IndexWrite:
    """What one ingestion knows at its last safe point, before it changes a store."""

    request: IngestionRequest
    collection: str
    lexical_collection: str
    # The provider batches are saved under the live collection, also while a rebuild is staged.
    checkpoint_collection: str
    bundle: KnowledgeBundle
    prepared: PreparedChunking
    existing: VectorCollection | None
    requires_rebuild: bool
    chunker: ChunkerName
    chunking: ChunkingConfig
    options: IndexOptions
    fingerprint: SourceFingerprint
    language: TextLanguage
    started_at: datetime


EmbeddingSlot = Callable[[], AbstractAsyncContextManager[None]]


class _ChunkWriter:
    def __init__(
        self,
        *,
        vector_store: VectorStore,
        lexical_store: LexicalStore,
        collection: str,
        lexical_collection: str,
        language: TextLanguage,
        progress: ProgressListener,
        chunk_count: int,
        expected_dimensions: int | None,
        options: IndexOptions,
    ) -> None:
        self._vector_store = vector_store
        self._lexical_store = lexical_store
        self.collection = collection
        self._lexical_collection = lexical_collection
        self._language = language
        self._progress = progress
        self.chunk_count = chunk_count
        self.expected_dimensions = expected_dimensions
        self._options = options
        self.written_ids: set[str] = set()

    async def write(self, chunks: tuple[Chunk, ...], vectors: tuple[EmbeddingVector, ...]) -> None:
        chosen_dimensions = self._options.embedding_dimensions
        if chosen_dimensions is not None:
            vectors = tuple(shortened(vector, chosen_dimensions) for vector in vectors)
        dimensions = uniform_dimensions(vectors)
        if self.expected_dimensions is not None and dimensions != self.expected_dimensions:
            raise EmbeddingDimensionsChangedError(
                collection=self.collection,
                stored_dimensions=self.expected_dimensions,
                embedded_dimensions=dimensions,
            )
        self.expected_dimensions = dimensions
        await self._vector_store.upsert(
            VectorUpsertRequest(
                collection=self.collection,
                chunks=chunks,
                vectors=vectors,
                quantization=self._options.quantization,
            )
        )
        await self._lexical_store.upsert(
            LexicalUpsertRequest(
                collection=self._lexical_collection, language=self._language, chunks=chunks
            )
        )
        self.written_ids.update(chunk.chunk_id for chunk in chunks)
        self._progress(
            ProgressUpdate(
                step=INGESTION_STEP_EMBEDDING,
                done=len(self.written_ids),
                total=self.chunk_count,
            )
        )


class IngestionPipeline:
    def __init__(
        self,
        *,
        loader: KnowledgeBaseLoader,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        graph_store: GraphStore | None,
        lexical_store: LexicalStore,
        text_language_of: Callable[[str], TextLanguage],
        config: IngestionConfig,
        embedding_batch_client: EmbeddingBatchClient | None = None,
        checkpoints: EmbeddingBatchCheckpoints | None = None,
        chunk_context_writer: ChunkContextWriter | None = None,
        parse_variants: ParseVariants | None = None,
        vector_store_connection_id: str,
        embedding_slot: EmbeddingSlot = nullcontext,
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._loader = loader
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._graph_store = graph_store
        self._lexical_store = lexical_store
        self._text_language_of = text_language_of
        self._config = config
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()
        self._collection_namer = CollectionNamer(
            embedding_model_name=embedding_model.model_name,
            vector_store_connection_id=vector_store_connection_id,
        )
        self._provider_batch_embedding = (
            ProviderBatchEmbedding(
                client=embedding_batch_client,
                checkpoints=(
                    checkpoints if checkpoints is not None else InMemoryEmbeddingBatchCheckpoints()
                ),
                poll_interval_seconds=config.batch_poll_interval_seconds,
            )
            if embedding_batch_client is not None
            else None
        )
        self._chunk_context_writer = chunk_context_writer
        self._parse_variants = (
            parse_variants if parse_variants is not None else KnowledgeBaseParseOnly()
        )
        self._vector_store_connection_id = vector_store_connection_id
        self._embedding_slot = embedding_slot
        self._prepared_chunking: PreparedChunking | None = None

    @property
    def embedding_model_name(self) -> str:
        return self._embedding_model.model_name

    @property
    def vector_store_connection_id(self) -> str:
        return self._vector_store_connection_id

    def ensure_can_build(self, chunking: ChunkingConfig, options: IndexOptions) -> None:
        """Runs before anything is deleted, so a refused build leaves the old index in place."""
        self._vector_store.ensure_supports(options.quantization)
        is_late = chunking.chunk_context is ChunkContextMode.LATE
        if is_late and not self._embedding_model.supports_late_chunking:
            raise LateChunkingUnsupportedError(model_name=self.embedding_model_name)

    @property
    def supports_provider_batch(self) -> bool:
        return self._provider_batch_embedding is not None

    async def ingest(
        self,
        request: IngestionRequest,
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> IngestionReport:
        root_request = RootObservationRequest(
            name=f"ingest.{request.knowledge_base_id}",
            input=request.model_dump(mode="json"),
            metadata={"embedding_model": self.embedding_model_name},
            tags=("ingest", request.knowledge_base_id, request.index_id),
        )
        with self._tracing.root_observation(root_request) as root:
            report = await self._ingest(request, progress, stop_requested)
            report_payload = report.model_dump(mode="json")
            root.update(ObservationUpdate(output=report_payload, metadata=report_payload))
            return report

    async def wait_for_provider_batch(
        self,
        request: IngestionRequest,
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> None:
        provider_batch_embedding = self._provider_batch_embedding
        is_batch_rebuild = request.use_provider_batch and request.rebuild
        if provider_batch_embedding is None or not is_batch_rebuild:
            return
        collection = self._collection_namer.collection_for(
            request.knowledge_base_id, request.index_id
        )
        existing = await self._vector_store.describe_collection(collection)
        resolved_chunking = self._resolved_chunking(request, existing)
        resolved_options = _resolved_options(request, existing)
        bundle = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._loaded_bundle,
            request.knowledge_base_id,
            resolved_options,
        )
        preparation_key = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._preparation_key,
            collection,
            bundle,
            resolved_chunking,
            resolved_options,
        )
        chunker = build_chunker_router(
            resolved_chunking, embedding_model=self._embedding_model, tracing=self._tracing
        )
        prepared = await self._chunking_results(
            bundle,
            chunker,
            chunking=resolved_chunking,
            progress=progress,
            preparation_key=preparation_key,
            collection=collection,
            stored_context_models=(),
            stop_requested=stop_requested,
        )
        self._prepared_chunking = prepared
        chunks = tuple(chunk for result in prepared.results for chunk in result.chunks)
        if len(chunks) < self._config.batch_min_chunks:
            return
        await provider_batch_embedding.submit_and_wait(
            collection, chunks, progress, stop_requested=stop_requested
        )

    def _loaded_bundle(self, knowledge_base_id: str, options: IndexOptions) -> KnowledgeBundle:
        return self._loader.load(
            KnowledgeBaseSource(
                knowledge_base_id=knowledge_base_id,
                root=self._config.knowledge_bases_directory / knowledge_base_id,
                parse_root=self._parse_variants.parse_root(knowledge_base_id, options),
            )
        )

    def _preparation_key(
        self,
        collection: str,
        bundle: KnowledgeBundle,
        chunking: ChunkingConfig,
        options: IndexOptions,
    ) -> str:
        fingerprint = source_fingerprint(
            bundle,
            chunking=chunking,
            options=options,
            embedding_model=self.embedding_model_name,
            embedding_provider_type=self._config.embedding_provider_type,
            now=datetime.now(UTC),
        )
        return f"{collection}:{fingerprint.digest}"

    async def _ingest(
        self,
        request: IngestionRequest,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> IngestionReport:
        ingestion_started = datetime.now(UTC)
        collection = self._collection_namer.collection_for(
            request.knowledge_base_id, request.index_id
        )
        lexical_collection = self._collection_namer.lexical_collection_for(
            request.knowledge_base_id, request.index_id
        )
        existing = await self._vector_store.describe_collection(collection)
        language = await run_blocking(
            BlockingPool.FILES_AND_CPU, self._text_language_of, request.knowledge_base_id
        )
        requires_rebuild = _requires_rebuild(request, existing) or not _lexical_in_sync(
            existing, await self._lexical_store.describe_collection(lexical_collection), language
        )
        resolved_chunking = self._resolved_chunking(request, existing)
        resolved_options = _resolved_options(request, existing)
        self.ensure_can_build(resolved_chunking, resolved_options)
        logger.info(
            "ingestion_started",
            knowledge_base_id=request.knowledge_base_id,
            index_id=request.index_id,
            chunker=str(resolved_chunking.chunker),
            rebuild=requires_rebuild,
        )
        bundle = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._loaded_bundle,
            request.knowledge_base_id,
            resolved_options,
        )
        if not requires_rebuild:
            self._guard_embedding_model_change(collection, existing)
        fingerprint = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            source_fingerprint,
            bundle,
            chunking=resolved_chunking,
            options=resolved_options,
            embedding_model=self.embedding_model_name,
            embedding_provider_type=self._config.embedding_provider_type,
            now=ingestion_started,
        )
        unchanged_last_report = (
            None
            if requires_rebuild
            else _last_report_if_unchanged(existing, fingerprint, now=ingestion_started)
        )
        if unchanged_last_report is not None:
            return await self._unchanged_report(
                bundle,
                unchanged_last_report,
                ingestion_started=ingestion_started,
                progress=progress,
            )
        stored_context_models = () if request.rebuild else _stored_context_models(existing)
        chunker = build_chunker_router(
            resolved_chunking, embedding_model=self._embedding_model, tracing=self._tracing
        )
        prepared = await self._chunking_results(
            bundle,
            chunker,
            chunking=resolved_chunking,
            progress=progress,
            preparation_key=f"{collection}:{fingerprint.digest}",
            collection=collection,
            stored_context_models=stored_context_models,
            stop_requested=stop_requested,
        )
        # From here a cancel waits for the write. A stop request still ends it between two batches:
        # the index has no manifest then, so queries refuse it and the next ingest completes it.
        raise_if_stop_requested(stop_requested, collection=collection)
        return await finish_before_cancel(
            self._write_index(
                _IndexWrite(
                    request=request,
                    collection=collection,
                    lexical_collection=lexical_collection,
                    checkpoint_collection=collection,
                    bundle=bundle,
                    prepared=prepared,
                    existing=existing,
                    requires_rebuild=requires_rebuild,
                    chunker=chunker.name,
                    chunking=resolved_chunking,
                    options=resolved_options,
                    fingerprint=fingerprint,
                    language=language,
                    started_at=ingestion_started,
                ),
                progress,
                stop_requested,
            )
        )

    async def _write_index(
        self, write: _IndexWrite, progress: ProgressListener, stop_requested: asyncio.Event | None
    ) -> IngestionReport:
        replaces_live_index = (
            write.requires_rebuild
            and write.existing is not None
            and write.existing.manifest is not None
        )
        if not replaces_live_index:
            return await self._write_collections(write, progress, stop_requested)
        request = write.request
        staged = replace(
            write,
            collection=self._collection_namer.staging_collection_for(
                request.knowledge_base_id, request.index_id
            ),
            lexical_collection=self._collection_namer.lexical_staging_collection_for(
                request.knowledge_base_id, request.index_id
            ),
        )
        try:
            report = await self._write_collections(staged, progress, stop_requested)
            await self._replace_live_index(live=write, staged=staged)
        finally:
            await self._delete_existing(staged.collection, staged.lexical_collection)
        return report

    async def _replace_live_index(self, *, live: _IndexWrite, staged: _IndexWrite) -> None:
        chunk_count = len(
            {chunk.chunk_id for result in staged.prepared.results for chunk in result.chunks}
        )
        if chunk_count == 0:
            # No document is left to index, so no index is left either.
            await self._delete_existing(live.collection, live.lexical_collection)
            return
        await self._copy_when_readable(
            CollectionCopyRequest(
                source=staged.collection,
                target=live.collection,
                index_id=live.request.index_id,
                expected_chunks=chunk_count,
            )
        )
        await self._lexical_store.copy_collection(
            LexicalCopyRequest(source=staged.lexical_collection, target=live.lexical_collection)
        )

    async def _copy_when_readable(self, request: CollectionCopyRequest) -> None:
        """Some hosted stores, such as Pinecone, show a write only seconds later."""
        deadline = monotonic() + READABLE_WITHIN_SECONDS
        while True:
            try:
                return await self._vector_store.copy_collection(request)
            except (CollectionNotFoundError, IncompleteCollectionError):
                if monotonic() >= deadline:
                    raise
            await asyncio.sleep(READABLE_POLL_SECONDS)

    async def _write_collections(
        self, write: _IndexWrite, progress: ProgressListener, stop_requested: asyncio.Event | None
    ) -> IngestionReport:
        request = write.request
        collection = write.collection
        lexical_collection = write.lexical_collection
        stored_dimensions = None if write.requires_rebuild else _stored_dimensions(write.existing)
        embeds_by_document = write.chunking.chunk_context is ChunkContextMode.LATE
        if write.requires_rebuild:
            await self._delete_existing(collection, lexical_collection)
        chunk_diff = await self._chunk_diff(
            write.prepared.results,
            collection,
            rewrites_every_chunk=_has_outdated_record_format(write.existing),
            rewrites_whole_documents=embeds_by_document,
        )
        if not write.requires_rebuild:
            await self._mark_building(collection, write.existing)
            await self._lexical_store.clear_manifest(lexical_collection)
        embedded = await self._embed_and_upsert(
            collection,
            lexical_collection,
            chunk_diff.changed_chunks,
            stored_dimensions,
            write.language,
            progress,
            options=write.options,
            checkpoint_collection=write.checkpoint_collection,
            use_provider_batch=request.use_provider_batch,
            embeds_by_document=embeds_by_document,
            stop_requested=stop_requested,
        )
        await self._vector_store.delete_chunks(
            ChunkDeletionRequest(collection=collection, chunk_ids=chunk_diff.stale_chunk_ids)
        )
        await self._lexical_store.delete_chunks(
            LexicalDeletionRequest(
                collection=lexical_collection, chunk_ids=chunk_diff.stale_chunk_ids
            )
        )
        graph_sync = await self._sync_graph(write.bundle, progress)
        report = IngestionReport(
            knowledge_base_id=request.knowledge_base_id,
            index_id=request.index_id,
            concepts=len(write.bundle.concepts),
            chunks_total=len(chunk_diff.fresh_chunks),
            chunks_upserted=len(chunk_diff.changed_chunks),
            chunks_unchanged=len(chunk_diff.fresh_chunks) - len(chunk_diff.changed_chunks),
            chunks_deleted=len(chunk_diff.stale_chunk_ids),
            average_chunk_characters=average_chunk_characters(chunk_diff.fresh_chunks),
            concepts_deleted_from_graph=graph_sync.concepts_deleted,
            edges_created=graph_sync.edges_created,
            edges_skipped_broken=graph_sync.edges_skipped_broken,
            embedding_model=self.embedding_model_name,
            chunker=write.chunker,
            chunking=write.chunking,
            options=write.options,
            ingested_at=datetime.now(UTC),
            duration_ms=_duration_milliseconds_since(write.started_at),
            rebuilt=write.requires_rebuild,
            usage=chunk_diff.usage.plus(embedded.usage),
        )
        await self._persist_manifests(
            collection,
            lexical_collection,
            report,
            embedded.dimensions or stored_dimensions,
            write.fingerprint,
            write.language,
            write.prepared.context_models,
        )
        logger.info(
            "ingestion_completed",
            knowledge_base_id=request.knowledge_base_id,
            index_id=request.index_id,
            concepts=report.concepts,
            chunks_upserted=report.chunks_upserted,
            chunks_deleted=report.chunks_deleted,
            edges_created=report.edges_created,
            duration_ms=report.duration_ms,
            rebuilt=write.requires_rebuild,
        )
        return report

    async def _unchanged_report(
        self,
        bundle: KnowledgeBundle,
        last_report: IngestionReport,
        *,
        ingestion_started: datetime,
        progress: ProgressListener,
    ) -> IngestionReport:
        concept_count = len(bundle.concepts)
        progress(
            ProgressUpdate(step=INGESTION_STEP_CHUNKING, done=concept_count, total=concept_count)
        )
        progress(ProgressUpdate(step=INGESTION_STEP_EMBEDDING, done=0, total=0))
        graph_sync = await self._sync_graph_if_changed(bundle, progress)
        report = IngestionReport(
            knowledge_base_id=last_report.knowledge_base_id,
            index_id=last_report.index_id,
            concepts=concept_count,
            chunks_total=last_report.chunks_total,
            chunks_upserted=0,
            chunks_unchanged=last_report.chunks_total,
            chunks_deleted=0,
            average_chunk_characters=last_report.average_chunk_characters,
            concepts_deleted_from_graph=graph_sync.concepts_deleted,
            edges_created=graph_sync.edges_created,
            edges_skipped_broken=graph_sync.edges_skipped_broken,
            embedding_model=last_report.embedding_model,
            chunker=last_report.chunker,
            chunking=last_report.chunking,
            options=last_report.options,
            ingested_at=datetime.now(UTC),
            duration_ms=_duration_milliseconds_since(ingestion_started),
            skipped_unchanged=True,
        )
        logger.info(
            "ingestion_skipped_unchanged",
            knowledge_base_id=report.knowledge_base_id,
            index_id=report.index_id,
            duration_ms=report.duration_ms,
        )
        return report

    def _resolved_chunking(
        self, request: IngestionRequest, existing: VectorCollection | None
    ) -> ChunkingConfig:
        if request.chunking is not None:
            return request.chunking
        if existing is not None and existing.manifest is not None:
            return existing.manifest.chunking
        return self._config.default_chunking

    async def ensure_parses(
        self,
        request: IngestionRequest,
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> None:
        """Writes the parses that the index of the request reads and that do not exist yet."""
        await self._parse_variants.ensure(
            request.knowledge_base_id,
            await self.resolved_options(request),
            progress=progress,
            stop_requested=stop_requested,
        )

    async def resolved_options(self, request: IngestionRequest) -> IndexOptions:
        collection = self._collection_namer.collection_for(
            request.knowledge_base_id, request.index_id
        )
        return _resolved_options(request, await self._vector_store.describe_collection(collection))

    async def _chunk_diff(
        self,
        chunking_results: tuple[ChunkingResult, ...],
        collection: str,
        *,
        rewrites_every_chunk: bool,
        rewrites_whole_documents: bool,
    ) -> ChunkDiff:
        with self._tracing.span(SpanRequest(name="ingest.chunk_diff")) as observation:
            chunk_diff = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                _diffed,
                chunking_results,
                await self._vector_store.fetch(ChunkFetchRequest(collection=collection)),
                rewrites_every_chunk=rewrites_every_chunk,
                rewrites_whole_documents=rewrites_whole_documents,
            )
            observation.update(
                ObservationUpdate(
                    metadata={
                        "fresh": len(chunk_diff.fresh_chunks),
                        "changed": len(chunk_diff.changed_chunks),
                        "stale": len(chunk_diff.stale_chunk_ids),
                    }
                )
            )
            return chunk_diff

    async def _chunking_results(
        self,
        bundle: KnowledgeBundle,
        chunker: ChunkerRouter,
        *,
        chunking: ChunkingConfig,
        progress: ProgressListener,
        preparation_key: str,
        collection: str,
        stored_context_models: tuple[str, ...],
        stop_requested: asyncio.Event | None,
    ) -> PreparedChunking:
        concept_count = len(bundle.concepts)
        prepared = self._prepared_chunking
        self._prepared_chunking = None
        if prepared is not None and prepared.preparation_key == preparation_key:
            progress(
                ProgressUpdate(
                    step=INGESTION_STEP_CHUNKING, done=concept_count, total=concept_count
                )
            )
            return prepared
        chunking_results: list[ChunkingResult] = []
        for concept in bundle.concepts:
            chunking_results.append(
                await chunker.chunk(
                    ChunkingRequest(
                        knowledge_base_id=bundle.knowledge_base_id,
                        concept=concept,
                        include_breadcrumb=chunking.include_breadcrumb,
                    )
                )
            )
            progress(
                ProgressUpdate(
                    step=INGESTION_STEP_CHUNKING,
                    done=len(chunking_results),
                    total=concept_count,
                )
            )
        await self._ensure_store_accepts(chunking_results)
        contextual = await self._with_search_context(
            chunking_results,
            chunking,
            collection=collection,
            stored_context_models=stored_context_models,
            progress=progress,
            stop_requested=stop_requested,
        )
        return PreparedChunking(
            preparation_key=preparation_key,
            results=contextual.results,
            context_models=contextual.context_models,
        )

    async def _with_search_context(
        self,
        chunking_results: Sequence[ChunkingResult],
        chunking: ChunkingConfig,
        *,
        collection: str,
        stored_context_models: tuple[str, ...],
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> ContextualChunking:
        if chunking.chunk_context is ChunkContextMode.LATE:
            return ContextualChunking(
                results=await run_blocking(
                    BlockingPool.FILES_AND_CPU, with_document_hashes, chunking_results
                )
            )
        if chunking.chunk_context is not ChunkContextMode.CONTEXTUAL:
            return ContextualChunking(results=tuple(chunking_results))
        if self._chunk_context_writer is None:
            raise ChunkContextModelMissingError()
        contextual = await self._chunk_context_writer.with_contexts(
            chunking_results,
            stored_models=stored_context_models,
            collection=collection,
            progress=progress,
            stop_requested=stop_requested,
        )
        await self._ensure_store_accepts(contextual.results)
        return contextual

    async def _ensure_store_accepts(self, chunking_results: Sequence[ChunkingResult]) -> None:
        await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._vector_store.ensure_accepts,
            tuple(chunk for result in chunking_results for chunk in result.chunks),
        )

    # The graph stays: _sync_graph updates it after the write, so a stopped rebuild keeps it.
    async def _delete_existing(self, collection: str, lexical_collection: str) -> None:
        await self._vector_store.delete_collection(collection)
        await self._lexical_store.delete_collection(lexical_collection)

    def _guard_embedding_model_change(
        self, collection: str, existing: VectorCollection | None
    ) -> None:
        if existing is None or existing.manifest is None:
            return
        stored_model = existing.manifest.embedding_model
        if stored_model != self.embedding_model_name:
            raise EmbeddingModelMismatchError(
                collection=collection,
                stored_model=stored_model,
                current_model=self.embedding_model_name,
            )

    async def _embed_and_upsert(
        self,
        collection: str,
        lexical_collection: str,
        chunks: Sequence[Chunk],
        stored_dimensions: int | None,
        language: TextLanguage,
        progress: ProgressListener,
        *,
        options: IndexOptions,
        checkpoint_collection: str,
        use_provider_batch: bool,
        embeds_by_document: bool,
        stop_requested: asyncio.Event | None,
    ) -> EmbeddedChunks:
        writer = _ChunkWriter(
            vector_store=self._vector_store,
            lexical_store=self._lexical_store,
            collection=collection,
            lexical_collection=lexical_collection,
            language=language,
            progress=progress,
            chunk_count=len(chunks),
            expected_dimensions=stored_dimensions,
            options=options,
        )
        progress(ProgressUpdate(step=INGESTION_STEP_EMBEDDING, done=0, total=len(chunks)))
        if embeds_by_document:
            usage = await self._write_by_document(writer, chunks, stop_requested)
            return EmbeddedChunks(dimensions=writer.expected_dimensions, usage=usage)
        provider_batch_embedding = self._provider_batch_embedding if use_provider_batch else None
        usage = (
            await self._write_provider_batches(
                provider_batch_embedding,
                writer,
                chunks,
                progress,
                stop_requested,
                checkpoint_collection=checkpoint_collection,
            )
            if provider_batch_embedding is not None
            else ModelUsage()
        )
        remaining_chunks = [chunk for chunk in chunks if chunk.chunk_id not in writer.written_ids]
        usage = usage.plus(await self._write_embedded(writer, remaining_chunks, stop_requested))
        if provider_batch_embedding is not None:
            await provider_batch_embedding.forget(checkpoint_collection)
        return EmbeddedChunks(dimensions=writer.expected_dimensions, usage=usage)

    async def _write_embedded(
        self, writer: _ChunkWriter, chunks: Sequence[Chunk], stop_requested: asyncio.Event | None
    ) -> ModelUsage:
        usages: list[ModelUsage] = []
        unwritten_chunks: list[Chunk] = []
        unwritten_vectors: list[EmbeddingVector] = []

        async def write_all() -> None:
            if unwritten_chunks:
                await writer.write(tuple(unwritten_chunks), tuple(unwritten_vectors))
                unwritten_chunks.clear()
                unwritten_vectors.clear()

        batches = embedded_ahead(
            batched(chunks, self._embedding_model.texts_per_request),
            self._embedded,
            window=self._config.embedding_requests_ahead,
            stop_requested=stop_requested,
        )
        try:
            async with aclosing(batches) as embedded_batches:
                async for batch, embedding in embedded_batches:
                    usages.append(embedding.usage)
                    unwritten_chunks.extend(batch)
                    unwritten_vectors.extend(embedding.vectors)
                    if len(unwritten_chunks) >= self._config.embed_batch_size:
                        await write_all()
        except EmbeddingError:
            # These vectors are paid, so the next ingest finds them in the index.
            await write_all()
            raise
        await write_all()
        if len(writer.written_ids) < writer.chunk_count:
            raise_if_stop_requested(stop_requested, collection=writer.collection)
        return summed_usage(usages)

    async def _embedded(self, chunks: Sequence[Chunk]) -> EmbeddingResult:
        async with self._embedding_slot():
            return await self._embedding_model.embed(
                EmbeddingRequest(
                    texts=tuple(chunk.search_text for chunk in chunks), input_type="document"
                )
            )

    async def _write_by_document(
        self,
        writer: _ChunkWriter,
        chunks: Sequence[Chunk],
        stop_requested: asyncio.Event | None,
    ) -> ModelUsage:
        usage = ModelUsage()
        for document_chunks in documents_of(chunks):
            raise_if_stop_requested(stop_requested, collection=writer.collection)
            embedding = await self._embedding_model.embed_passages(
                PassagesEmbeddingRequest(
                    passages=tuple(chunk.search_text for chunk in document_chunks)
                )
            )
            batch_size = self._config.embed_batch_size
            for chunk_batch, vector_batch in zip(
                batched(document_chunks, batch_size),
                batched(embedding.vectors, batch_size),
                strict=True,
            ):
                await writer.write(chunk_batch, vector_batch)
            usage = usage.plus(embedding.usage)
        return usage

    async def _write_provider_batches(
        self,
        provider_batch_embedding: ProviderBatchEmbedding,
        writer: _ChunkWriter,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
        *,
        checkpoint_collection: str,
    ) -> ModelUsage:
        finished = await provider_batch_embedding.finished_batches(
            checkpoint_collection, chunks, progress, stop_requested=stop_requested
        )
        chunks_by_id = {chunk.chunk_id: chunk for chunk in chunks}
        usage = ModelUsage()
        for handle in finished.handles:
            prompt_tokens = 0
            async with aclosing(provider_batch_embedding.pages(handle)) as pages:
                async for page in pages:
                    raise_if_stop_requested(stop_requested, collection=writer.collection)
                    page_chunks = [
                        chunks_by_id[item_id]
                        for item_id in page.vectors
                        if item_id in chunks_by_id and item_id not in writer.written_ids
                    ]
                    for batch in batched(page_chunks, self._config.embed_batch_size):
                        await writer.write(
                            batch, tuple(page.vectors[chunk.chunk_id] for chunk in batch)
                        )
                    prompt_tokens += page.prompt_tokens
            usage = usage.plus(await provider_batch_embedding.usage(handle, prompt_tokens))
        fallback_count = len(chunks) - len(writer.written_ids)
        if finished.handles and fallback_count:
            logger.warning(
                "embedding_batch_fallback",
                collection=writer.collection,
                chunks=fallback_count,
                reasons=list(finished.fallback_reasons),
            )
        return usage

    async def _sync_graph_if_changed(
        self, bundle: KnowledgeBundle, progress: ProgressListener
    ) -> GraphSyncReport:
        if self._graph_store is None:
            return await self._sync_graph(bundle, progress)
        stored_hashes = await self._graph_store.concept_hashes(
            GraphConceptHashesRequest(knowledge_base_id=bundle.knowledge_base_id)
        )
        bundle_hashes_by_path = {concept.path: concept.content_hash for concept in bundle.concepts}
        if stored_hashes.content_hashes_by_path != bundle_hashes_by_path:
            return await self._sync_graph(bundle, progress)
        concept_count = len(bundle_hashes_by_path)
        progress(
            ProgressUpdate(step=INGESTION_STEP_LINKING, done=concept_count, total=concept_count)
        )
        broken_link_count = sum(
            1 for link in bundle.links if link.target not in bundle_hashes_by_path
        )
        return GraphSyncReport(edges_skipped_broken=broken_link_count)

    async def _sync_graph(
        self, bundle: KnowledgeBundle, progress: ProgressListener
    ) -> GraphSyncReport:
        if self._graph_store is None:
            progress(ProgressUpdate(step=INGESTION_STEP_LINKING, done=0, total=0))
            return GraphSyncReport()
        existing_paths = bundle.paths
        resolvable_links = tuple(link for link in bundle.links if link.target in existing_paths)
        linking_total = len(bundle.concepts) + len(resolvable_links)
        linked_count = 0
        progress(ProgressUpdate(step=INGESTION_STEP_LINKING, done=0, total=linking_total))
        edges_created = 0
        for link_batch in batched(resolvable_links, self._config.graph_batch_size):
            edges_created += await self._graph_store.upsert_links(
                GraphLinkUpsertRequest(knowledge_base_id=bundle.knowledge_base_id, links=link_batch)
            )
            linked_count += len(link_batch)
            progress(
                ProgressUpdate(step=INGESTION_STEP_LINKING, done=linked_count, total=linking_total)
            )
        for concept_batch in batched(bundle.concepts, self._config.graph_batch_size):
            await self._graph_store.upsert_concepts(
                GraphConceptUpsertRequest(
                    knowledge_base_id=bundle.knowledge_base_id, concepts=concept_batch
                )
            )
            linked_count += len(concept_batch)
            progress(
                ProgressUpdate(step=INGESTION_STEP_LINKING, done=linked_count, total=linking_total)
            )
        concepts_deleted = await self._graph_store.prune_concepts(
            GraphPruneRequest(
                knowledge_base_id=bundle.knowledge_base_id,
                keep_paths=tuple(concept.path for concept in bundle.concepts),
            )
        )
        return GraphSyncReport(
            edges_created=edges_created,
            edges_skipped_broken=len(bundle.links) - len(resolvable_links),
            concepts_deleted=concepts_deleted,
        )

    async def _mark_building(self, collection: str, existing: VectorCollection | None) -> None:
        manifest = existing.manifest if existing is not None else None
        if manifest is None:
            return
        await self._vector_store.upsert(
            VectorUpsertRequest(
                collection=collection,
                chunks=(),
                vectors=(),
                manifest=manifest.model_copy(
                    update={
                        "building": True,
                        "source_fingerprint": None,
                        "source_fingerprint_expires_at": None,
                    }
                ),
                quantization=manifest.options.quantization,
            )
        )

    async def _persist_manifests(
        self,
        collection: str,
        lexical_collection: str,
        report: IngestionReport,
        embedding_dimensions: int | None,
        fingerprint: SourceFingerprint,
        language: TextLanguage,
        context_models: tuple[str, ...],
    ) -> None:
        if embedding_dimensions is None:
            logger.warning(
                "ingestion_manifest_skipped",
                collection=collection,
                knowledge_base_id=report.knowledge_base_id,
                index_id=report.index_id,
            )
            return
        # The vector manifest goes last, so a failure between the two writes leaves the manifests
        # out of step and the next ingest rebuilds the collection.
        await self._lexical_store.upsert(
            LexicalUpsertRequest(
                collection=lexical_collection,
                language=language,
                manifest=LexicalCollectionManifest(
                    last_ingested_at=report.ingested_at, language=language
                ),
            )
        )
        await self._vector_store.upsert(
            VectorUpsertRequest(
                collection=collection,
                chunks=(),
                vectors=(),
                manifest=CollectionManifest(
                    embedding_model=report.embedding_model,
                    embedding_provider_type=self._config.embedding_provider_type,
                    embedding_dimensions=embedding_dimensions,
                    index_id=report.index_id,
                    chunking=report.chunking,
                    options=report.options,
                    chunk_context_models=context_models,
                    last_ingested_at=report.ingested_at,
                    last_report=report,
                    record_format_version=CURRENT_RECORD_FORMAT_VERSION,
                    source_fingerprint=fingerprint.digest,
                    source_fingerprint_expires_at=fingerprint.expires_at,
                ),
                quantization=report.options.quantization,
            )
        )
