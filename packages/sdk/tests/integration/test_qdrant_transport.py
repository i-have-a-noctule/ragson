"""The requests of a Qdrant client, over real HTTP.

Catches:
- a compressed answer over plain HTTP, which makes every manifest read wait 40 ms
- two servers that start on a new Qdrant together, where the slower one reports the store as failing
"""

from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_sdk.vector_stores.catalog import CATALOG_NAME
from ragson_testkit.wiremock import Lane


async def test_plain_http_asks_for_an_uncompressed_answer(lane: Lane) -> None:
    store = QdrantVectorStore(url=lane.root_url())

    await store.is_reachable()
    await store.close()

    [request] = lane.requests_to("collections")
    assert request.headers["Accept-Encoding"] == "identity"


async def test_a_catalog_that_another_server_created_first_is_ready(lane: Lane) -> None:
    lane.answer_next(
        f"collections/{CATALOG_NAME}/exists",
        {"result": {"exists": False}, "status": "ok", "time": 0},
    )
    lane.fail_once(f"collections/{CATALOG_NAME}", status=409)
    store = QdrantVectorStore(url=lane.root_url())

    await store.connect()
    await store.close()

    assert len(lane.requests_to(f"collections/{CATALOG_NAME}")) == 1
