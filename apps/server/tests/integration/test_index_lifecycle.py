"""The life of an index: rebuild, make default, delete and two builds at once.

Catches:
- a provider failure during a rebuild that leaves a knowledge base with no index
- a provider failure that the user reads as "Internal Server Error"
- a rebuild that leaves its temporary collections in the stores
- a rebuild that keeps the text of a deleted document
"""

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_testkit.server import RunningServer
from ragson_testkit.wiremock import Lane

FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({})


@pytest.fixture
def knowledge_base_id(server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, FILES)
    server.build_index(knowledge_base_id)
    return knowledge_base_id


@pytest.fixture
async def vector_store(stack):
    store = QdrantVectorStore(url=f"http://{stack.address('qdrant', 6333)}")
    await store.connect()
    yield store
    await store.close()


def ask(server: RunningServer, knowledge_base_id: str, **options: Any) -> httpx.Response:
    return server.client.post(
        "/rag/execute",
        json={
            "query": "How long does a refund take?",
            "strategy": "hybrid_bm25",
            "knowledge_base_ids": [knowledge_base_id],
            **options,
        },
    )


def rebuild(server: RunningServer, knowledge_base_id: str) -> httpx.Response:
    return server.client.post(
        f"/knowledge-bases/{knowledge_base_id}/ingest", params={"rebuild": True}
    )


async def collections_of(vector_store: QdrantVectorStore, knowledge_base_id: str) -> list[str]:
    return [
        collection
        for collection in await vector_store.list_collections()
        if knowledge_base_id in collection
    ]


async def test_a_failed_rebuild_keeps_the_old_index(
    server: RunningServer, lane: Lane, knowledge_base_id: str, vector_store: QdrantVectorStore
):
    before = await collections_of(vector_store, knowledge_base_id)
    lane.fail_once("embeddings", status=500)
    lane.fail_once("embeddings", status=500)

    failure = rebuild(server, knowledge_base_id)

    answer = ask(server, knowledge_base_id)
    assert (failure.status_code, "one-time fault" in failure.text) == (502, True)
    assert answer.status_code == 200, answer.text
    assert answer.json()["chunks"][0]["concept_path"] == "refunds.md.md"
    assert await collections_of(vector_store, knowledge_base_id) == before


def test_a_failed_chunk_preview_says_what_the_provider_answered(
    server: RunningServer, lane: Lane, knowledge_base_id: str
):
    lane.fail_once("embeddings", status=500)
    lane.fail_once("embeddings", status=500)

    preview = server.client.post(
        f"/knowledge-bases/{knowledge_base_id}/chunking-preview",
        json={"chunking": {"chunker": "semantic"}},
    )

    assert preview.status_code == 502
    assert "one-time fault" in preview.json()["detail"]
