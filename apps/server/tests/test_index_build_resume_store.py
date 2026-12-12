from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import FixedSizeChunking
from ragson_sdk.embedding_batches.schemas import EmbeddingBatchClientName, EmbeddingBatchHandle
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase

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


def test_pending_builds_survive_a_reopen_and_are_deleted_by_key(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    SqlAppDatabase.for_sqlite(database_path=database_path).index_builds.save_pending(PENDING_BUILD)
    store = SqlAppDatabase.for_sqlite(database_path=database_path).index_builds

    assert store.list_pending() == (PENDING_BUILD,)

    store.save_pending(PENDING_BUILD)
    assert len(store.list_pending()) == 1
    store.delete_pending(
        PENDING_BUILD.knowledge_base_id, PENDING_BUILD.embedding_model, PENDING_BUILD.index_id
    )
    assert store.list_pending() == ()


def test_checkpoints_are_saved_replaced_and_cleared_by_collection(tmp_path):
    store = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").index_builds

    assert store.load_checkpoint(CHECKPOINT.collection) is None
    store.save_checkpoint(CHECKPOINT)
    replaced = CHECKPOINT.model_copy(update={"chunk_digest": "another-digest"})
    store.save_checkpoint(replaced)

    assert store.load_checkpoint(CHECKPOINT.collection) == replaced
    store.clear_checkpoint(CHECKPOINT.collection)
    assert store.load_checkpoint(CHECKPOINT.collection) is None
