import pytest
from typing_extensions import override

from rag_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from rag_sdk.ingestion.errors import EmbeddingModelMismatchError
from rag_sdk.ingestion.schemas import IngestionRequest
from rag_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from rag_sdk.vector_stores.naming import collection_name_for
from rag_sdk.vector_stores.schemas import (
    CURRENT_RECORD_FORMAT_VERSION,
    LEGACY_RECORD_FORMAT_VERSION,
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
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        if input_type == "document":
            self.document_batches += 1
        return super()._embed_batch(texts, input_type)


def test_ingest_reports_counts_and_persists_collection_manifest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)

    report = harness.pipeline().ingest(DEMO_INGESTION)

    assert report.concepts == 4
    assert report.chunks_upserted > 0
    assert report.chunks_deleted == 0
    assert report.edges_created == 3
    assert report.edges_skipped_broken == 1
    collection = harness.vector_store.describe_collection(DEMO_COLLECTION)
    assert collection is not None
    assert collection.manifest is not None
    assert collection.manifest.embedding_model == FAKE_EMBEDDINGS_MODEL_NAME
    assert collection.manifest.chunking.chunker == "markdown_headings"
    assert collection.manifest.last_report is not None
    assert collection.manifest.last_report.chunks_upserted == report.chunks_upserted


def test_reingest_without_changes_skips_embedding(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    counting_embedding_model = CountingEmbeddingModel()
    pipeline = harness.pipeline(counting_embedding_model)
    pipeline.ingest(DEMO_INGESTION)
    batches_after_first_ingest = counting_embedding_model.document_batches

    second_report = pipeline.ingest(DEMO_INGESTION)

    assert counting_embedding_model.document_batches == batches_after_first_ingest
    assert second_report.chunks_upserted == 0
    assert second_report.chunks_unchanged > 0


def test_ingest_deletes_chunks_of_removed_concepts(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    pipeline.ingest(DEMO_INGESTION)
    assert harness.vector_store.chunks_in(DEMO_COLLECTION)
    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / DEMO_HYBRID_CONCEPT_PATH).unlink()

    report = pipeline.ingest(DEMO_INGESTION)

    assert report.concepts == 3
    assert report.chunks_deleted > 0
    assert report.concepts_deleted_from_graph == 1
    remaining_paths = {
        chunk.concept_path for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)
    }
    assert DEMO_HYBRID_CONCEPT_PATH not in remaining_paths


def test_ingest_raises_when_embedding_model_changed_without_rebuild(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    pipeline.ingest(DEMO_INGESTION)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(update={"embedding_model": "tampered-model"})

    with pytest.raises(EmbeddingModelMismatchError, match="embedding model changed"):
        pipeline.ingest(DEMO_INGESTION)


def test_rebuild_reingests_every_chunk(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    first_report = pipeline.ingest(DEMO_INGESTION)

    rebuild_report = pipeline.ingest(DEMO_INGESTION.model_copy(update={"rebuild": True}))

    assert rebuild_report.rebuilt is True
    assert rebuild_report.chunks_upserted == first_report.chunks_upserted
    assert rebuild_report.chunks_unchanged == 0


def test_frontmatter_only_change_rewrites_the_concept_chunks(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    pipeline.ingest(DEMO_INGESTION)
    concept_file = tmp_path / DEMO_KNOWLEDGE_BASE_ID / DEMO_HYBRID_CONCEPT_PATH
    concept_file.write_text(
        concept_file.read_text(encoding="utf-8").replace(
            "tags: [retrieval]", "tags: [retrieval, fusion]"
        ),
        encoding="utf-8",
    )

    report = pipeline.ingest(DEMO_INGESTION)

    hybrid_chunks = [
        chunk
        for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)
        if chunk.concept_path == DEMO_HYBRID_CONCEPT_PATH
    ]
    assert report.chunks_upserted == len(hybrid_chunks)
    assert all(chunk.concept.tags == ("retrieval", "fusion") for chunk in hybrid_chunks)


def test_collection_with_legacy_record_format_rewrites_every_chunk(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    pipeline.ingest(DEMO_INGESTION)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(
        update={"record_format_version": LEGACY_RECORD_FORMAT_VERSION}
    )

    report = pipeline.ingest(DEMO_INGESTION)

    assert report.rebuilt is False
    assert report.chunks_upserted == report.chunks_total
    assert stored.manifest.record_format_version == CURRENT_RECORD_FORMAT_VERSION
