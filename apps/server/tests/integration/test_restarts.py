"""A server that dies while it works.

Catches:
- a paid provider batch that a restart submits again
- an index build that disappears, or that never ends, after a restart
"""

from collections.abc import Callable

from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

OPEN_BATCH = {
    "id": "batch-1",
    "object": "batch",
    "endpoint": "/v1/embeddings",
    "input_file_id": "file-input",
    "completion_window": "24h",
    "status": "in_progress",
    "created_at": 1767000000,
}


async def test_a_paid_batch_is_finished_and_not_paid_again_after_a_kill(
    start_server: Callable[..., RunningServer], lane: Lane, unique_name: Callable[[str], str]
):
    server = start_server(
        {
            "OPENAI_API_KEY": "test-key",
            "OPENAI_BASE_URL": lane.base_url(),
            "EMBEDDING_BATCH_MIN_CHUNKS": "1",
            "EMBEDDING_BATCH_POLL_INTERVAL_SECONDS": "3",
        }
    )
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    lane.answer_next("batches/batch-1", OPEN_BATCH)
    server.start_index_build(
        knowledge_base_id,
        embedding={"connection_id": "env:openai", "model": "text-embedding-3-small"},
    )

    async def is_polled() -> bool:
        return len(lane.requests_to("batches/batch-1")) > 0

    async def is_ready() -> bool:
        return [index["status"] for index in server.indexes(knowledge_base_id)] == ["ready"]

    await wait_until(is_polled, waits_for="the first question about the batch")
    server.kill()
    server.restart()
    await wait_until(is_ready, waits_for="the index of the paid batch")

    assert len(lane.requests_to("batches")) == 1
    assert lane.requests_to("embeddings") == []
