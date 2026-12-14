from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.schemas import ChunkVectorsRequest, VectorUpsertRequest

COLLECTION = "knowledge_base_demo"


async def test_the_vectors_of_chosen_chunks_leave_out_what_is_gone():
    store = FakeVectorStore()
    chunks = tuple(
        Chunk(
            chunk_id=f"a.md::{ordinal}",
            knowledge_base_id="demo",
            concept_path="a.md",
            ordinal=ordinal,
            text="text",
            content_hash="hash",
        )
        for ordinal in range(3)
    )
    vectors = ((1.0, 0.0), (0.0, 1.0), (0.6, 0.8))
    await store.upsert(VectorUpsertRequest(collection=COLLECTION, chunks=chunks, vectors=vectors))

    found = await store.vectors_of(
        ChunkVectorsRequest(collection=COLLECTION, chunk_ids=("a.md::2", "a.md::0", "gone"))
    )

    assert found == {"a.md::0": vectors[0], "a.md::2": vectors[2]}
    assert (
        await store.vectors_of(ChunkVectorsRequest(collection="gone", chunk_ids=("a.md::0",))) == {}
    )
    assert await store.vectors_of(ChunkVectorsRequest(collection=COLLECTION, chunk_ids=())) == {}
