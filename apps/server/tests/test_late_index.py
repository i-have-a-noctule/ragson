from typing import override

from ragson_sdk.chunking.schemas import ChunkContextMode, RecursiveChunking
from ragson_sdk.embeddings.schemas import EmbeddingBatch
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.testing.embeddings import (
    EMBEDDING_DIMENSIONS,
    FakeEmbeddingModel,
    deterministic_vector,
)
from ragson_sdk.vector_stores.schemas import ChunkDeletionRequest, VectorUpsertRequest
from ragson_server.infrastructure.catalogs.local_model_catalog import LOCAL_MODEL_CATALOG
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_api_e2e import make_client, wait_for_index_builds

LATE = RecursiveChunking(chunk_size=100, chunk_overlap=0, chunk_context=ChunkContextMode.LATE)


class LateEmbeddingModel(FakeEmbeddingModel):
    def __init__(self) -> None:
        super().__init__()
        self.documents: list[tuple[str, ...]] = []

    @property
    @override
    def supports_late_chunking(self) -> bool:
        return True

    @override
    async def _embed_passages(self, passages: tuple[str, ...]) -> EmbeddingBatch:
        self.documents.append(passages)
        return EmbeddingBatch(vectors=tuple(deterministic_vector(text) for text in passages))


async def test_a_late_index_embeds_each_document_once_and_again_only_after_an_edit(tmp_path):
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    write_demo_bundle(bundle)
    embedding_model = LateEmbeddingModel()
    pipeline = build_harness(tmp_path, embedding_model=embedding_model).pipeline()

    built = await pipeline.ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, chunking=LATE)
    )
    documents_of_the_build = list(embedding_model.documents)
    embedding_model.documents.clear()
    edited_document = bundle / "concepts/hybrid.md"
    edited_document.write_text(f"{edited_document.read_text()}\nUna frase nueva.\n")
    synced = await pipeline.ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))

    assert len(documents_of_the_build) == built.concepts
    assert sum(map(len, documents_of_the_build)) == built.chunks_upserted
    assert len(embedding_model.documents) == 1
    assert len(embedding_model.documents[0]) == synced.chunks_upserted > 1


async def test_a_half_written_document_is_embedded_whole_again(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    embedding_model = LateEmbeddingModel()
    harness = build_harness(tmp_path, embedding_model=embedding_model)
    request = IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, chunking=LATE)
    await harness.pipeline().ingest(request)
    (collection,) = await harness.vector_store.list_collections()
    document = next(passages for passages in embedding_model.documents if len(passages) > 1)
    await harness.vector_store.delete_chunks(
        ChunkDeletionRequest(collection=collection, chunk_ids=("concepts/hybrid.md::0",))
    )
    manifest = await harness.vector_store.read_manifest(collection)
    assert manifest is not None
    interrupted_manifest = manifest.model_copy(update={"source_fingerprint": None})
    await harness.vector_store.upsert(
        VectorUpsertRequest(
            collection=collection, chunks=(), vectors=(), manifest=interrupted_manifest
        )
    )
    embedding_model.documents.clear()

    await harness.pipeline().ingest(request)

    assert embedding_model.documents == [document]


async def test_a_late_build_uses_the_same_dimensions_and_names_its_index(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, embedding_model=LateEmbeddingModel())
    client, _ = make_client(tmp_path, harness=harness)
    with client:
        client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": LATE.model_dump(mode="json")},
        )
        indexes = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)

    late = next(index for index in indexes if index["index_id"] == "recursive-100-0-late")
    assert late["status"] == "ready"
    (collection,) = await harness.vector_store.list_collections()
    manifest = await harness.vector_store.read_manifest(collection)
    assert manifest is not None
    assert manifest.embedding_dimensions == EMBEDDING_DIMENSIONS


async def test_a_model_without_token_vectors_is_refused_before_the_build(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        body = {"chunking": LATE.model_dump(mode="json")}
        build = client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes", json=body)
        ingest = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest?rebuild=true", json=body
        )

    assert build.status_code == 422
    assert "mean pooling" in build.json()["detail"]
    assert ingest.status_code == 409
    assert len(await harness.vector_store.list_collections()) == 1


def test_only_the_models_with_mean_pooling_offer_late_chunking():
    assert {
        model_id for model_id, spec in LOCAL_MODEL_CATALOG.items() if spec.supports_late_chunking
    } == {
        "nomic-ai/nomic-embed-text-v1.5",
        "intfloat/multilingual-e5-large",
        "intfloat/e5-base-v2",
        "sentence-transformers/all-mpnet-base-v2",
        "sentence-transformers/all-MiniLM-L6-v2",
    }
