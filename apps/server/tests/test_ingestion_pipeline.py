import asyncio
from datetime import UTC, datetime, timedelta
from typing import override

import pytest

from ragson_sdk.chunking.schemas import WholeDocumentChunking
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.embeddings.errors import EmbeddingRequestError
from ragson_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from ragson_sdk.graph_stores.schemas import GraphConceptUpsertRequest
from ragson_sdk.ingestion.errors import EmbeddingModelMismatchError, IngestionInterruptedError
from ragson_sdk.ingestion.schemas import (
    INGESTION_STEP_CHUNKING,
    INGESTION_STEP_EMBEDDING,
    INGESTION_STEP_LINKING,
    IngestionRequest,
)
from ragson_sdk.lexical_stores.errors import LexicalStoreOperationError
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.errors import ChunkTooLargeError
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import (
    CURRENT_RECORD_FORMAT_VERSION,
    LEGACY_RECORD_FORMAT_VERSION,
    ChunkFetchRequest,
    VectorUpsertRequest,
)
from tests.conftest import (
    DEMO_HYBRID_CONCEPT_PATH,
    DEMO_KNOWLEDGE_BASE_ID,
    build_harness,
    write_demo_bundle,
)

DEMO_COLLECTION = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
DEMO_INGESTION = IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)


class CountingEmbeddingModel(FakeEmbeddingModel):
    def __init__(self) -> None:
        super().__init__()
        self.document_batches = 0

    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        if input_type == "document":
            self.document_batches += 1
        return await super()._embed_batch(texts, input_type)


class FailingDocumentEmbeddingModel(FakeEmbeddingModel):
    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        if input_type == "document":
            raise EmbeddingRequestError("provider rate limit")
        return await super()._embed_batch(texts, input_type)


class CountingVectorStore(FakeVectorStore):
    def __init__(self) -> None:
        super().__init__()
        self.upserted_batch_sizes: list[int] = []
        self.fetch_calls = 0

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        if request.chunks:
            self.upserted_batch_sizes.append(len(request.chunks))
        await super()._upsert(request)

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        self.fetch_calls += 1
        return await super()._fetch(request)


class CountingGraphStore(FakeGraphStore):
    def __init__(self) -> None:
        super().__init__()
        self.concept_upserts = 0

    @override
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        self.concept_upserts += 1
        await super()._upsert_concepts(request)


async def test_ingest_reports_chunking_then_embedding_then_linking_progress(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    updates: list[ProgressUpdate] = []

    report = await harness.pipeline().ingest(DEMO_INGESTION, progress=updates.append)

    steps = list(dict.fromkeys(update.step for update in updates))
    assert steps == [INGESTION_STEP_CHUNKING, INGESTION_STEP_EMBEDDING, INGESTION_STEP_LINKING]
    chunking = [update.done for update in updates if update.step == INGESTION_STEP_CHUNKING]
    assert chunking == list(range(1, report.concepts + 1))
    embedding = [update for update in updates if update.step == INGESTION_STEP_EMBEDDING]
    assert embedding[-1] == ProgressUpdate(
        step=INGESTION_STEP_EMBEDDING, done=report.chunks_upserted, total=report.chunks_upserted
    )
    linking = [update for update in updates if update.step == INGESTION_STEP_LINKING]
    linked_items = report.concepts + report.edges_created
    assert linking[0] == ProgressUpdate(step=INGESTION_STEP_LINKING, done=0, total=linked_items)
    assert linking[-1] == ProgressUpdate(
        step=INGESTION_STEP_LINKING, done=linked_items, total=linked_items
    )


async def test_ingest_embeds_and_upserts_in_batches(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    vector_store = CountingVectorStore()
    harness = build_harness(tmp_path, vector_store=vector_store)

    report = await harness.pipeline(embed_batch_size=3).ingest(DEMO_INGESTION)

    assert report.chunks_upserted == 4
    assert vector_store.upserted_batch_sizes == [3, 1]


async def test_reingest_without_changes_reports_an_empty_embedding_step(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    updates: list[ProgressUpdate] = []

    await pipeline.ingest(DEMO_INGESTION, progress=updates.append)

    embedding = [update for update in updates if update.step == INGESTION_STEP_EMBEDDING]
    assert embedding == [ProgressUpdate(step=INGESTION_STEP_EMBEDDING, done=0, total=0)]


async def test_ingest_reports_counts_and_persists_collection_manifest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)

    report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert report.concepts == 4
    assert report.chunks_upserted > 0
    assert report.chunks_deleted == 0
    assert report.edges_created == 3
    assert report.edges_skipped_broken == 1
    collection = await harness.vector_store.describe_collection(DEMO_COLLECTION)
    assert collection is not None
    assert collection.manifest is not None
    assert collection.manifest.embedding_model == FAKE_EMBEDDINGS_MODEL_NAME
    assert collection.manifest.chunking.chunker == "markdown_headings"
    assert collection.manifest.last_report is not None
    assert collection.manifest.last_report.chunks_upserted == report.chunks_upserted


async def test_reingest_without_changes_skips_embedding(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    counting_embedding_model = CountingEmbeddingModel()
    pipeline = harness.pipeline(counting_embedding_model)
    await pipeline.ingest(DEMO_INGESTION)
    batches_after_first_ingest = counting_embedding_model.document_batches

    second_report = await pipeline.ingest(DEMO_INGESTION)

    assert counting_embedding_model.document_batches == batches_after_first_ingest
    assert second_report.chunks_upserted == 0
    assert second_report.chunks_unchanged > 0


class RefusingVectorStore(FakeVectorStore):
    @override
    def _ensure_accepts(self, chunk: Chunk) -> None:
        raise ChunkTooLargeError(
            store="Refusing store",
            chunk_id=chunk.chunk_id,
            concept_path=chunk.concept_path,
            size_bytes=2,
            limit_bytes=1,
        )


async def test_a_chunk_over_a_store_limit_fails_before_any_embedding_is_paid(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    embedding_model = CountingEmbeddingModel()
    harness = build_harness(tmp_path, vector_store=RefusingVectorStore())

    with pytest.raises(ChunkTooLargeError):
        await harness.pipeline(embedding_model).ingest(DEMO_INGESTION)

    assert embedding_model.document_batches == 0


async def test_ingest_deletes_chunks_of_removed_concepts(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    assert harness.vector_store.chunks_in(DEMO_COLLECTION)
    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / DEMO_HYBRID_CONCEPT_PATH).unlink()

    report = await pipeline.ingest(DEMO_INGESTION)

    assert report.concepts == 3
    assert report.chunks_deleted > 0
    assert report.concepts_deleted_from_graph == 1
    remaining_paths = {
        chunk.concept_path for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)
    }
    assert DEMO_HYBRID_CONCEPT_PATH not in remaining_paths


async def test_ingest_raises_when_embedding_model_changed_without_rebuild(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(update={"embedding_model": "tampered-model"})

    with pytest.raises(EmbeddingModelMismatchError, match="embedding model changed"):
        await pipeline.ingest(DEMO_INGESTION)


async def test_rebuild_reingests_every_chunk(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    first_report = await pipeline.ingest(DEMO_INGESTION)

    rebuild_report = await pipeline.ingest(DEMO_INGESTION.model_copy(update={"rebuild": True}))

    assert rebuild_report.rebuilt is True
    assert rebuild_report.chunks_upserted == first_report.chunks_upserted
    assert rebuild_report.chunks_unchanged == 0


async def test_frontmatter_only_change_rewrites_the_concept_chunks(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    concept_file = tmp_path / DEMO_KNOWLEDGE_BASE_ID / DEMO_HYBRID_CONCEPT_PATH
    concept_file.write_text(
        concept_file.read_text(encoding="utf-8").replace(
            "tags: [retrieval]", "tags: [retrieval, fusion]"
        ),
        encoding="utf-8",
    )

    report = await pipeline.ingest(DEMO_INGESTION)

    hybrid_chunks = [
        chunk
        for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)
        if chunk.concept_path == DEMO_HYBRID_CONCEPT_PATH
    ]
    assert report.chunks_upserted == len(hybrid_chunks)
    assert all(chunk.concept.tags == ("retrieval", "fusion") for chunk in hybrid_chunks)


async def test_collection_with_legacy_record_format_rewrites_every_chunk(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(
        update={"record_format_version": LEGACY_RECORD_FORMAT_VERSION}
    )

    report = await pipeline.ingest(DEMO_INGESTION)

    assert report.rebuilt is False
    assert report.chunks_upserted == report.chunks_total
    assert stored.manifest.record_format_version == CURRENT_RECORD_FORMAT_VERSION


async def test_unchanged_reingest_returns_early_with_the_last_counts(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    vector_store = CountingVectorStore()
    harness = build_harness(tmp_path, vector_store=vector_store)
    pipeline = harness.pipeline()
    first_report = await pipeline.ingest(DEMO_INGESTION)
    fetch_calls_after_first_ingest = vector_store.fetch_calls

    second_report = await pipeline.ingest(DEMO_INGESTION)

    assert second_report.skipped_unchanged is True
    assert vector_store.fetch_calls == fetch_calls_after_first_ingest
    assert second_report.chunks_total == first_report.chunks_total
    assert second_report.chunks_unchanged == first_report.chunks_total
    assert second_report.chunks_upserted == 0
    assert second_report.edges_skipped_broken == first_report.edges_skipped_broken


async def test_ingest_stores_the_source_fingerprint_in_the_manifest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)

    await harness.pipeline().ingest(DEMO_INGESTION)

    manifest = harness.vector_store.collections[DEMO_COLLECTION].manifest
    assert manifest is not None
    assert manifest.source_fingerprint is not None


async def test_changed_concept_file_skips_the_early_return(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    with (tmp_path / DEMO_KNOWLEDGE_BASE_ID / "concepts" / "bm25.md").open("a") as concept_file:
        concept_file.write("\nMás detalles sobre BM25.\n")

    report = await pipeline.ingest(DEMO_INGESTION)

    assert report.skipped_unchanged is False
    assert report.chunks_upserted > 0


async def test_expired_source_fingerprint_reingests(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await pipeline.ingest(DEMO_INGESTION)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(
        update={"source_fingerprint_expires_at": datetime.now(UTC) - timedelta(minutes=1)}
    )

    report = await pipeline.ingest(DEMO_INGESTION)

    assert report.skipped_unchanged is False


async def test_unchanged_reingest_fills_an_empty_graph_then_leaves_it_alone(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    graph_store = CountingGraphStore()
    harness = build_harness(tmp_path, graph_store=graph_store)
    await harness.pipeline(include_graph=False).ingest(DEMO_INGESTION)
    pipeline = harness.pipeline()

    filling_report = await pipeline.ingest(DEMO_INGESTION)
    upserts_after_filling = graph_store.concept_upserts
    await pipeline.ingest(DEMO_INGESTION)

    assert filling_report.skipped_unchanged is True
    assert filling_report.edges_created == 3
    assert len(graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID]) == filling_report.concepts
    assert upserts_after_filling > 0
    assert graph_store.concept_upserts == upserts_after_filling


async def test_an_ingest_that_fails_after_a_chunking_change_disables_the_early_return(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    rechunking = DEMO_INGESTION.model_copy(update={"chunking": WholeDocumentChunking()})

    with pytest.raises(EmbeddingRequestError):
        await harness.pipeline(FailingDocumentEmbeddingModel()).ingest(rechunking)
    retry_report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert retry_report.skipped_unchanged is False


class GraphSyncInterruptedError(Exception):
    pass


def interrupt_after_first_graph_batch(update: ProgressUpdate) -> None:
    if update.step == INGESTION_STEP_LINKING and update.done > 0:
        raise GraphSyncInterruptedError


async def test_unchanged_reingest_repairs_a_graph_sync_interrupted_after_its_first_batch(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline(include_graph=False).ingest(DEMO_INGESTION)
    pipeline = harness.pipeline()
    with pytest.raises(GraphSyncInterruptedError):
        await pipeline.ingest(DEMO_INGESTION, progress=interrupt_after_first_graph_batch)

    repair_report = await pipeline.ingest(DEMO_INGESTION)

    assert repair_report.skipped_unchanged is True
    assert len(harness.graph_store.links[DEMO_KNOWLEDGE_BASE_ID]) == 3
    assert len(harness.graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID]) == repair_report.concepts


async def test_ingest_writes_every_chunk_and_the_manifest_to_the_lexical_store(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)

    await harness.pipeline().ingest(DEMO_INGESTION)

    vector_collection = await harness.vector_store.describe_collection(DEMO_COLLECTION)
    lexical_collection = await harness.lexical_store.describe_collection(
        harness.lexical_collection_for(DEMO_COLLECTION)
    )
    assert vector_collection is not None and vector_collection.manifest is not None
    assert lexical_collection is not None and lexical_collection.manifest is not None
    assert lexical_collection.chunk_count == vector_collection.chunk_count
    assert (
        lexical_collection.manifest.last_ingested_at == vector_collection.manifest.last_ingested_at
    )


async def test_an_empty_lexical_store_forces_a_rebuild(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    harness.lexical_store.collections.clear()

    report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert report.rebuilt is True
    assert report.chunks_upserted == report.chunks_total
    assert harness.lexical_store.chunks_in(harness.lexical_collection_for(DEMO_COLLECTION))


async def test_a_lexical_store_in_step_keeps_the_unchanged_shortcut(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)

    report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert report.skipped_unchanged is True


async def test_a_lexical_collection_without_a_vector_collection_is_rebuilt(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    lexical_chunk_ids = set(
        harness.lexical_store.collections[harness.lexical_collection_for(DEMO_COLLECTION)].chunks
    )
    harness.lexical_store.collections[harness.lexical_collection_for(DEMO_COLLECTION)].chunks[
        "ghost"
    ] = next(iter(harness.lexical_store.chunks_in(harness.lexical_collection_for(DEMO_COLLECTION))))
    await harness.vector_store.delete_collection(DEMO_COLLECTION)

    await harness.pipeline().ingest(DEMO_INGESTION)

    assert (
        set(
            harness.lexical_store.collections[
                harness.lexical_collection_for(DEMO_COLLECTION)
            ].chunks
        )
        == lexical_chunk_ids
    )


async def test_a_failed_lexical_write_forces_a_rebuild_on_the_next_ingest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / DEMO_HYBRID_CONCEPT_PATH).write_text(
        "---\ntype: concept\ntitle: Hybrid\n---\n\n# Hybrid\n\nEdited text.\n", encoding="utf-8"
    )
    original_upsert = harness.lexical_store._upsert

    async def failing_upsert(request):
        if request.chunks:
            raise ConnectionError("lexical store down")
        await original_upsert(request)

    harness.lexical_store._upsert = failing_upsert
    with pytest.raises(LexicalStoreOperationError):
        await harness.pipeline().ingest(DEMO_INGESTION)
    harness.lexical_store._upsert = original_upsert

    report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert report.rebuilt is True
    assert any(
        "Edited text." in chunk.text
        for chunk in harness.lexical_store.chunks_in(
            harness.lexical_collection_for(DEMO_COLLECTION)
        )
    )


class StoppingEmbeddingModel(CountingEmbeddingModel):
    """Asks for a stop while it embeds its first batch, as a server shutdown does."""

    def __init__(self, stop_requested: asyncio.Event) -> None:
        super().__init__()
        self._stop_requested = stop_requested

    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        self._stop_requested.set()
        return await super()._embed_batch(texts, input_type)


async def test_a_stop_request_ends_the_write_after_its_batch_and_the_next_ingest_completes(
    tmp_path,
):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    stop_requested = asyncio.Event()
    stopping_model = StoppingEmbeddingModel(stop_requested)

    with pytest.raises(IngestionInterruptedError):
        await harness.pipeline(stopping_model, embed_batch_size=1).ingest(
            DEMO_INGESTION, stop_requested=stop_requested
        )
    batches_before_the_stop = stopping_model.document_batches
    manifest_after_the_stop = await harness.vector_store.read_manifest(DEMO_COLLECTION)
    report = await harness.pipeline().ingest(DEMO_INGESTION)

    assert batches_before_the_stop == 1
    assert manifest_after_the_stop is None
    assert len(harness.vector_store.chunks_in(DEMO_COLLECTION)) == report.chunks_total


async def test_a_stopped_rebuild_keeps_the_knowledge_graph(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    nodes_before = dict(harness.graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID])
    links_before = set(harness.graph_store.links[DEMO_KNOWLEDGE_BASE_ID])
    stop_requested = asyncio.Event()

    with pytest.raises(IngestionInterruptedError):
        await harness.pipeline(StoppingEmbeddingModel(stop_requested), embed_batch_size=1).ingest(
            DEMO_INGESTION.model_copy(update={"rebuild": True}), stop_requested=stop_requested
        )

    assert nodes_before
    assert links_before
    assert harness.graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID] == nodes_before
    assert harness.graph_store.links[DEMO_KNOWLEDGE_BASE_ID] == links_before


async def test_an_incremental_ingestion_marks_its_manifest_building_until_it_completes(
    tmp_path,
):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(DEMO_INGESTION)
    # Two edited concepts give two batches, so the stop lands between them.
    for concept_file in sorted((tmp_path / DEMO_KNOWLEDGE_BASE_ID).rglob("*.md"))[:2]:
        concept_file.write_text(
            concept_file.read_text(encoding="utf-8") + "\n\nEdited text.\n", encoding="utf-8"
        )
    stop_requested = asyncio.Event()

    with pytest.raises(IngestionInterruptedError):
        await harness.pipeline(StoppingEmbeddingModel(stop_requested), embed_batch_size=1).ingest(
            DEMO_INGESTION, stop_requested=stop_requested
        )
    manifest_after_the_stop = await harness.vector_store.read_manifest(DEMO_COLLECTION)
    await harness.pipeline().ingest(DEMO_INGESTION)
    manifest_after_completion = await harness.vector_store.read_manifest(DEMO_COLLECTION)

    assert manifest_after_the_stop is not None
    assert manifest_after_the_stop.building is True
    assert manifest_after_completion is not None
    assert manifest_after_completion.building is False
