"""The requests of a Qdrant client, over real HTTP.

Catches:
- a compressed answer over plain HTTP, which makes every manifest read wait 40 ms
"""

from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_testkit.wiremock import Lane


async def test_plain_http_asks_for_an_uncompressed_answer(lane: Lane) -> None:
    store = QdrantVectorStore(url=lane.root_url())

    await store.is_reachable()
    await store.close()

    [request] = lane.requests_to("collections")
    assert request.headers["Accept-Encoding"] == "identity"
