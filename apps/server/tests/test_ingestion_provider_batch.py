import asyncio
from typing import override

import pytest

from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.embedding_batches.errors import EmbeddingBatchUnavailableError
from ragson_sdk.embedding_batches.schemas import EmbeddingBatchHandle, EmbeddingBatchStatus
from ragson_sdk.ingestion.checkpoints import InMemoryEmbeddingBatchCheckpoints
from ragson_sdk.ingestion.errors import IngestionInterruptedError
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.provider_batch_embedding import chunk_digest
from ragson_sdk.ingestion.schemas import (
    INGESTION_STEP_CHUNKING,
    INGESTION_STEP_EMBEDDING,
    INGESTION_STEP_EMBEDDING_BATCH,
    INGESTION_STEP_LINKING,
    IngestionReport,
    IngestionRequest,
)
from ragson_sdk.testing.embedding_batches import FakeEmbeddingBatchClient
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import collection_name_for
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_ingestion_pipeline import CountingEmbeddingModel

DEMO_COLLECTION = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
BATCH_INGESTION = IngestionRequest(
    knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, rebuild=True, use_provider_batch=True
)
DEMO_CHUNK_COUNT = 4


class FlakyPollingClient(FakeEmbeddingBatchClient):
    def __init__(self, *, failed_polls: int) -> None:
        super().__init__(states=("in_progress", "completed"))
        self.failed_polls = failed_polls

    @override
    async def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        if self.failed_polls:
            self.failed_polls -= 1
            raise EmbeddingBatchUnavailableError("rate limited")
        return await super()._poll(handle)


async def build(
    pipeline: IngestionPipeline,
    *,
    progress=None,
    stop_requested: asyncio.Event | None = None,
) -> IngestionReport:
    listener = progress or (lambda update: None)
    await pipeline.wait_for_provider_batch(
        BATCH_INGESTION, progress=listener, stop_requested=stop_requested
    )
    return await pipeline.ingest(BATCH_INGESTION, progress=listener, stop_requested=stop_requested)


def stored_vectors(vector_store: FakeVectorStore) -> dict[str, tuple[float, ...]]:
    return dict(vector_store.collections[DEMO_COLLECTION].vectors)


async def synchronous_vectors(tmp_path) -> dict[str, tuple[float, ...]]:
    harness = build_harness(tmp_path / "synchronous")
    write_demo_bundle(tmp_path / "synchronous" / DEMO_KNOWLEDGE_BASE_ID)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    return stored_vectors(harness.vector_store)


@pytest.fixture
def demo(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    return build_harness(tmp_path, embedding_model=CountingEmbeddingModel())


async def test_a_completed_batch_embeds_every_chunk_without_the_synchronous_api(demo, tmp_path):
    client = FakeEmbeddingBatchClient(states=("pending", "in_progress", "completed"))
    checkpoints = InMemoryEmbeddingBatchCheckpoints()
    updates: list[ProgressUpdate] = []

    report = await build(
        demo.pipeline(embedding_batch_client=client, checkpoints=checkpoints),
        progress=updates.append,
    )

    assert report.chunks_upserted == DEMO_CHUNK_COUNT
    assert demo.embedding_model.document_batches == 0
    assert stored_vectors(demo.vector_store) == await synchronous_vectors(tmp_path)
    assert list(dict.fromkeys(update.step for update in updates)) == [
        INGESTION_STEP_CHUNKING,
        INGESTION_STEP_EMBEDDING_BATCH,
        INGESTION_STEP_EMBEDDING,
        INGESTION_STEP_LINKING,
    ]
    batch_updates = [update for update in updates if update.step == INGESTION_STEP_EMBEDDING_BATCH]
    assert batch_updates[-1] == ProgressUpdate(
        step=INGESTION_STEP_EMBEDDING_BATCH, done=DEMO_CHUNK_COUNT, total=DEMO_CHUNK_COUNT
    )
    assert checkpoints.checkpoints_by_collection == {}


async def test_the_live_index_stays_searchable_while_the_batch_runs(demo):
    await demo.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    client = FakeEmbeddingBatchClient(states=("in_progress", "completed"))
    stop_requested = asyncio.Event()
    stop_requested.set()
    pipeline = demo.pipeline(
        embedding_batch_client=client, checkpoints=InMemoryEmbeddingBatchCheckpoints()
    )

    with pytest.raises(IngestionInterruptedError):
        await pipeline.wait_for_provider_batch(BATCH_INGESTION, stop_requested=stop_requested)

    assert len(demo.vector_store.chunks_in(DEMO_COLLECTION)) == DEMO_CHUNK_COUNT


async def test_a_rejected_batch_gives_the_same_index_as_a_synchronous_build(demo, tmp_path):
    client = FakeEmbeddingBatchClient(rejects_submit=True)

    await build(demo.pipeline(embedding_batch_client=client))

    assert demo.embedding_model.document_batches > 0
    assert stored_vectors(demo.vector_store) == await synchronous_vectors(tmp_path)


@pytest.mark.parametrize("final_state", ["failed", "expired", "cancelled"])
async def test_a_batch_that_does_not_complete_falls_back_to_the_synchronous_api(
    demo, tmp_path, final_state
):
    client = FakeEmbeddingBatchClient(states=("in_progress", final_state))

    await build(demo.pipeline(embedding_batch_client=client))

    assert demo.embedding_model.document_batches > 0
    assert stored_vectors(demo.vector_store) == await synchronous_vectors(tmp_path)


async def test_the_partial_results_of_an_expired_batch_are_kept(demo, tmp_path):
    expected = await synchronous_vectors(tmp_path)
    kept_chunk_ids = frozenset(sorted(expected)[:3])
    client = FakeEmbeddingBatchClient(states=("expired",), partial_item_ids=kept_chunk_ids)

    report = await build(
        demo.pipeline(embedding_batch_client=client, embed_batch_size=DEMO_CHUNK_COUNT)
    )

    assert demo.embedding_model.document_batches == 1
    assert report.usage.prompt_tokens >= len(kept_chunk_ids)
    assert stored_vectors(demo.vector_store) == expected


async def test_only_the_failed_items_go_through_the_synchronous_api(demo, tmp_path):
    first_chunk_id = sorted(await synchronous_vectors(tmp_path))[0]
    client = FakeEmbeddingBatchClient(failed_item_ids=frozenset({first_chunk_id}))

    await build(demo.pipeline(embedding_batch_client=client, embed_batch_size=DEMO_CHUNK_COUNT))

    assert demo.embedding_model.document_batches == 1
    assert stored_vectors(demo.vector_store) == await synchronous_vectors(tmp_path)


async def test_a_transient_poll_error_keeps_waiting_for_the_batch(demo):
    client = FlakyPollingClient(failed_polls=3)

    await build(demo.pipeline(embedding_batch_client=client))

    assert demo.embedding_model.document_batches == 0


async def test_a_stopped_wait_keeps_the_checkpoint_and_the_next_run_submits_nothing(demo):
    client = FakeEmbeddingBatchClient(states=("in_progress", "in_progress", "completed"))
    checkpoints = InMemoryEmbeddingBatchCheckpoints()
    stop_requested = asyncio.Event()
    stop_requested.set()
    pipeline = demo.pipeline(embedding_batch_client=client, checkpoints=checkpoints)

    with pytest.raises(IngestionInterruptedError):
        await build(pipeline, stop_requested=stop_requested)
    assert DEMO_COLLECTION in checkpoints.checkpoints_by_collection

    report = await build(pipeline)

    assert len(client.submissions) == 1
    assert report.chunks_upserted == DEMO_CHUNK_COUNT
    assert demo.embedding_model.document_batches == 0
    assert checkpoints.checkpoints_by_collection == {}


async def test_a_checkpoint_of_other_chunks_is_replaced(demo):
    client = FakeEmbeddingBatchClient(states=("in_progress", "completed"))
    checkpoints = InMemoryEmbeddingBatchCheckpoints()
    stop_requested = asyncio.Event()
    stop_requested.set()
    pipeline = demo.pipeline(embedding_batch_client=client, checkpoints=checkpoints)
    with pytest.raises(IngestionInterruptedError):
        await build(pipeline, stop_requested=stop_requested)
    stored = checkpoints.checkpoints_by_collection[DEMO_COLLECTION]
    await checkpoints.save(stored.model_copy(update={"chunk_digest": "another-digest"}))

    await build(pipeline)

    assert len(client.submissions) == 2


async def test_a_build_below_the_minimum_chunk_count_stays_synchronous(demo):
    client = FakeEmbeddingBatchClient()

    await build(demo.pipeline(embedding_batch_client=client, batch_min_chunks=DEMO_CHUNK_COUNT + 1))

    assert client.submissions == []
    assert demo.embedding_model.document_batches > 0


async def test_an_ingest_that_does_not_ask_for_the_batch_keeps_the_checkpoint(demo):
    client = FakeEmbeddingBatchClient(states=("in_progress", "completed"))
    checkpoints = InMemoryEmbeddingBatchCheckpoints()
    stop_requested = asyncio.Event()
    stop_requested.set()
    pipeline = demo.pipeline(embedding_batch_client=client, checkpoints=checkpoints)
    with pytest.raises(IngestionInterruptedError):
        await build(pipeline, stop_requested=stop_requested)

    await pipeline.ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, rebuild=True))

    assert len(client.submissions) == 1
    assert DEMO_COLLECTION in checkpoints.checkpoints_by_collection


async def test_the_chunk_digest_is_stable_and_follows_the_chunk_order(demo):
    await demo.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    chunks = demo.vector_store.chunks_in(DEMO_COLLECTION)

    assert chunk_digest(chunks) == chunk_digest(tuple(chunks))
    assert chunk_digest(chunks) != chunk_digest(tuple(reversed(chunks)))
