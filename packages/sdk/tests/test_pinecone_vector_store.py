from unittest.mock import AsyncMock

import pytest
from pinecone.models.batch import BatchError
from pinecone.models.vectors.responses import UpsertResponse

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.integrations.pinecone.vector_store import PineconeVectorStore
from ragson_sdk.vector_stores.errors import VectorStoreWriteError
from ragson_sdk.vector_stores.schemas import VectorUpsertRequest

CHUNK = Chunk(
    chunk_id="concepts/a.md::0",
    knowledge_base_id="demo_kb",
    concept_path="concepts/a.md",
    ordinal=0,
    text="text",
    content_hash="a",
)
UPSERT = VectorUpsertRequest(collection="kb_demo", chunks=(CHUNK,), vectors=((1.0, 0.0),))


def store_that_answers(
    response: UpsertResponse, monkeypatch: pytest.MonkeyPatch
) -> tuple[PineconeVectorStore, AsyncMock]:
    store = PineconeVectorStore(
        api_key="test-key", cloud="aws", region="us-east-1", index_prefix="rag"
    )
    chunk_index = AsyncMock()
    chunk_index.upsert.return_value = response
    write_catalog_entry = AsyncMock()
    monkeypatch.setattr(store, "_chunk_index", AsyncMock(return_value=chunk_index))
    monkeypatch.setattr(store, "_catalog_entry", AsyncMock(return_value={}))
    monkeypatch.setattr(store, "_write_catalog_entry", write_catalog_entry)
    return store, write_catalog_entry


async def test_a_lost_batch_fails_the_upsert_before_the_manifest_is_saved(monkeypatch):
    lost_batch = BatchError(
        batch_index=0, items=[{"id": CHUNK.chunk_id}], error=TimeoutError(), error_message="timeout"
    )
    store, write_catalog_entry = store_that_answers(
        UpsertResponse(upserted_count=0, failed_item_count=1, errors=[lost_batch]), monkeypatch
    )

    with pytest.raises(VectorStoreWriteError, match="rejected 1 chunks: timeout"):
        await store.upsert(UPSERT)

    write_catalog_entry.assert_not_awaited()


async def test_a_complete_upsert_saves_the_manifest(monkeypatch):
    store, write_catalog_entry = store_that_answers(UpsertResponse(upserted_count=1), monkeypatch)

    await store.upsert(UPSERT)

    write_catalog_entry.assert_awaited_once()
