"""A vector store that stops while Ragson runs, as a stopped container does.

Catches:
- a stopped store that breaks the list of indexes
- a health check that says "ok" while no search can work
- a store that comes back and stays out until a restart of the server
"""

from collections.abc import Callable

from ragson_testkit.relay import TcpRelay
from ragson_testkit.server import RunningServer
from ragson_testkit.stack import TestStack
from ragson_testkit.waiting import wait_until


async def test_a_stopped_vector_store_leaves_the_list_and_returns_with_no_restart(
    start_server: Callable[..., RunningServer],
    relay_to: Callable[[str], TcpRelay],
    stack: TestStack,
    unique_name: Callable[[str], str],
):
    relay = relay_to(stack.address("qdrant", 6333))
    server = start_server({"QDRANT_URL": f"http://{relay.address}"})
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)

    async def has_no_index() -> bool:
        listed = server.client.get(
            f"/knowledge-bases/{knowledge_base_id}/indexes", params={"every_embedding_model": True}
        )
        return listed.json() == []

    async def has_its_index() -> bool:
        return [index["status"] for index in server.indexes(knowledge_base_id)] == ["ready"]

    relay.stop()

    health = server.client.get("/health").json()
    question = server.client.post(
        "/rag/execute",
        json={
            "query": "How long does a refund take?",
            "strategy": "simple",
            "knowledge_base_ids": [knowledge_base_id],
        },
    )
    assert (health["status"], health["vector_store"], health["database"]) == (
        "degraded",
        False,
        True,
    )
    assert question.status_code == 503
    await wait_until(has_no_index, waits_for="the stopped store to leave the list")

    relay.start()

    await wait_until(has_its_index, waits_for="the index of the store that came back")
    assert server.client.get("/health").json()["status"] == "ok"
