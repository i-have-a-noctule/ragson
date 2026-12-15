from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import RetrievalRequest
from ragson_server.infrastructure.catalogs.embedding_dimensions import (
    EMBEDDING_DIMENSIONS_CATALOG,
    embedding_dimensions_spec,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_api_e2e import make_client

SHORT_DIMENSIONS = 32


async def test_a_shorter_index_is_searched_with_a_query_vector_of_its_size(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            options=IndexOptions(embedding_dimensions=SHORT_DIMENSIONS),
        )
    )

    result = await VectorRetriever(
        embedding_model=harness.embedding_model, vector_store=harness.vector_store
    ).retrieve(
        RetrievalRequest(query="hybrid", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=3)
    )

    (collection,) = await harness.vector_store.list_collections()
    manifest = await harness.vector_store.read_manifest(collection)
    assert manifest is not None
    assert manifest.embedding_dimensions == SHORT_DIMENSIONS
    assert len(result.chunks) == 3


async def test_a_sync_without_options_keeps_the_size_of_the_index(tmp_path):
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    write_demo_bundle(bundle)
    harness = build_harness(tmp_path)
    options = IndexOptions(embedding_dimensions=SHORT_DIMENSIONS)
    await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, options=options)
    )
    edited_document = bundle / "concepts/hybrid.md"
    edited_document.write_text(f"{edited_document.read_text()}\nUna frase nueva.\n")

    synced = await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )

    assert synced.chunks_upserted > 0
    assert synced.options == options


def test_every_listed_size_is_shorter_than_the_model_and_has_its_vendor_page():
    for spec in EMBEDDING_DIMENSIONS_CATALOG:
        assert max(spec.sizes) < spec.full_size
        assert spec.documentation_url.startswith("https://")


def test_a_model_is_found_under_its_routing_prefix():
    routed = embedding_dimensions_spec("openai/text-embedding-3-small")

    assert routed is not None
    assert routed.sizes == (256, 512, 1024)
    assert embedding_dimensions_spec("Qwen/Qwen3-Embedding-0.6B") is not None
    assert embedding_dimensions_spec("BAAI/bge-m3") is None


async def test_an_undocumented_size_is_refused_before_the_build(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    with client:
        refused = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": {"chunker": "sentence"}, "options": {"embedding_dimensions": 512}},
        )
        catalog = client.get("/knowledge-bases/index-options").json()

    assert refused.status_code == 422
    assert "documents no shorter size" in refused.json()["detail"]
    assert await harness.vector_store.list_collections() == ()
    assert catalog["embedding_dimensions"][0]["sizes"] == [256, 512, 1024]
