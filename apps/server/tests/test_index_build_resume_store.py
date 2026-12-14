from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import FixedSizeChunking
from ragson_sdk.embedding_batches.schemas import EmbeddingBatchClientName, EmbeddingBatchHandle
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from tests.conftest import connected_app_database

PENDING_BUILD = PendingIndexBuild(
    knowledge_base_id="demo_kb",
    index_id="fixed-size-800-100",
    embedding_model="text-embedding-3-small",
    embedding_connection_id="env:openai",
    chunking=FixedSizeChunking(chunk_size=800, chunk_overlap=100),
    started_at=datetime(2026, 12, 8, tzinfo=UTC),
)
CHECKPOINT = EmbeddingBatchCheckpoint(
    collection="kb_demo_kb_collection",
    chunk_digest="digest",
    handles=(
        EmbeddingBatchHandle(
            batch_id="batch_1",
            client=EmbeddingBatchClientName.LITELLM,
            model="text-embedding-3-small",
            item_ids=("chunk-0", "chunk-1"),
            items_per_request=64,
            provider_data={"input_file_id": "file_in"},
        ),
    ),
)


async def test_pending_builds_survive_a_reopen_and_are_deleted_by_key(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    await connected_app_database(database_path).index_builds.save_pending(PENDING_BUILD)
    store = connected_app_database(database_path).index_builds

    assert await store.list_pending() == (PENDING_BUILD,)

    await store.save_pending(PENDING_BUILD)
    assert len(await store.list_pending()) == 1
    await store.delete_pending(
        PENDING_BUILD.knowledge_base_id, PENDING_BUILD.embedding_model, PENDING_BUILD.index_id
    )
    assert await store.list_pending() == ()


async def test_checkpoints_are_saved_replaced_and_cleared_by_collection(tmp_path):
    store = connected_app_database(tmp_path / "rag.sqlite3").index_builds

    assert await store.load_checkpoint(CHECKPOINT.collection) is None
    await store.save_checkpoint(CHECKPOINT)
    replaced = CHECKPOINT.model_copy(update={"chunk_digest": "another-digest"})
    await store.save_checkpoint(replaced)

    assert await store.load_checkpoint(CHECKPOINT.collection) == replaced
    await store.clear_checkpoint(CHECKPOINT.collection)
    assert await store.load_checkpoint(CHECKPOINT.collection) is None
