from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import ChunkContextMode, ChunkingConfig, RecursiveChunking
from ragson_sdk.ingestion.fingerprint import source_fingerprint
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.testing.embeddings import deterministic_vector
from ragson_sdk.testing.language_models import FAKE_ANSWER
from ragson_sdk.vector_stores.schemas import ChunkFetchRequest
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle

CONTEXTUAL = RecursiveChunking(
    chunk_size=100, chunk_overlap=0, chunk_context=ChunkContextMode.CONTEXTUAL
)


def harness_with_bundle(tmp_path) -> TestHarness:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    return build_harness(tmp_path)


def ingest(harness: TestHarness, chunking: ChunkingConfig | None, *, rebuild: bool = False):
    return harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, chunking=chunking, rebuild=rebuild
        )
    )


def test_a_contextual_index_embeds_the_context_and_stores_the_text_apart(tmp_path):
    harness = harness_with_bundle(tmp_path)
    ingest(harness, CONTEXTUAL)

    (collection,) = harness.vector_store.list_collections()
    chunks = harness.vector_store.fetch(ChunkFetchRequest(collection=collection))
    contextual = [chunk for chunk in chunks if chunk.context is not None]
    vectors = {stored.chunk.chunk_id: stored.vector for stored in vectors_of(harness, collection)}
    manifest = harness.vector_store.read_manifest(collection)

    assert contextual
    assert all(chunk.context == FAKE_ANSWER for chunk in contextual)
    assert all(FAKE_ANSWER not in chunk.text for chunk in chunks)
    assert vectors[contextual[0].chunk_id] == deterministic_vector(contextual[0].search_text)
    assert manifest is not None
    assert manifest.chunk_context_model == harness.language_model.model_name


def vectors_of(harness: TestHarness, collection: str):
    return harness.vector_store._fetch_vectors(collection)


def test_a_rebuild_and_a_sync_of_the_same_documents_make_no_call(tmp_path):
    harness = harness_with_bundle(tmp_path)
    ingest(harness, CONTEXTUAL)
    calls_of_the_first_build = len(harness.language_model.calls)

    rebuilt = ingest(harness, CONTEXTUAL, rebuild=True)
    synced = ingest(harness, None)

    assert calls_of_the_first_build > 0
    assert len(harness.language_model.calls) == calls_of_the_first_build
    assert rebuilt.rebuilt
    assert synced.skipped_unchanged


def test_an_index_without_the_mode_keeps_its_fingerprint(tmp_path):
    harness = harness_with_bundle(tmp_path)
    bundle = harness.pipeline()._loaded_bundle(DEMO_KNOWLEDGE_BASE_ID)
    plain = RecursiveChunking()
    digests = [
        source_fingerprint(
            bundle,
            chunking=chunking,
            embedding_model="fake",
            embedding_provider_type="fake",
            now=datetime.now(UTC),
        ).digest
        for chunking in (
            plain,
            RecursiveChunking.model_validate(plain.model_dump(exclude={"chunk_context"})),
            plain.model_copy(update={"chunk_context": ChunkContextMode.CONTEXTUAL}),
        )
    ]

    assert digests[0] == digests[1] != digests[2]
