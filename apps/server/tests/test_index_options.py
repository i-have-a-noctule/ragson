from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import RetrievalRequest
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle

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
