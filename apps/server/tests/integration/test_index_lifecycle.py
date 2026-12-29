"""The life of an index: rebuild, make default, delete and two builds at once.

Catches:
- a provider failure during a rebuild that leaves a knowledge base with no index
- a provider failure that the user reads as "Internal Server Error"
- a rebuild that leaves its temporary collections in the stores
- an added document that no search finds, or that pays for the old documents again
- a default index that is still the old one after Make default
- two builds of one index at the same time, which pay twice
- a delete that removes another index
"""

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_testkit.server import JobFailedError, RunningServer
from ragson_testkit.wiremock import Lane

FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    # One text in each request, so a provider can fail after a part of the index is written.
    return start_server({"EMBEDDING_BATCH_SIZE": "1"})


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


ONE_VECTOR = {
    "object": "list",
    "data": [{"object": "embedding", "index": 0, "embedding": [1, 0, 0.1]}],
}
BREADCRUMB_INDEX = {"chunker": "whole_doc", "include_breadcrumb": True}
BREADCRUMB_INDEX_ID = "whole-doc-breadcrumb"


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
    lane.answer_next("embeddings", ONE_VECTOR)
    lane.fail_once("embeddings", status=500)
    lane.fail_once("embeddings", status=500)

    failure = rebuild(server, knowledge_base_id)

    answer = ask(server, knowledge_base_id)
    assert (failure.status_code, "one-time fault" in failure.text) == (502, True)
    assert answer.status_code == 200, answer.text
    assert answer.json()["chunks"][0]["concept_path"] == "refunds.md.md"
    assert await collections_of(vector_store, knowledge_base_id) == before


async def test_a_rebuild_leaves_only_the_new_index(
    server: RunningServer, knowledge_base_id: str, vector_store: QdrantVectorStore
):
    before = await collections_of(vector_store, knowledge_base_id)

    report = rebuild(server, knowledge_base_id).json()

    assert (report["rebuilt"], report["chunks_upserted"]) == (True, 2)
    assert await collections_of(vector_store, knowledge_base_id) == before
    assert ask(server, knowledge_base_id).json()["chunks"][0]["concept_path"] == "refunds.md.md"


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


def test_an_added_document_is_found_and_only_its_text_is_paid(
    server: RunningServer, lane: Lane, knowledge_base_id: str
):
    paid_before = len(lane.requests_to("embeddings"))
    server.publish_documents(knowledge_base_id, {"plants.md": "# Plants\n\nWater the plants."})

    report = server.client.post(f"/knowledge-bases/{knowledge_base_id}/ingest").json()

    assert (report["chunks_upserted"], report["chunks_unchanged"]) == (1, 2)
    paid = [request.body for request in lane.requests_to("embeddings")[paid_before:]]
    assert len(paid) == 1
    assert "Water the plants." in paid[0]
    sources = {chunk["concept_path"] for chunk in ask(server, knowledge_base_id).json()["chunks"]}
    assert "plants.md.md" in sources


def test_make_default_changes_the_index_that_every_question_reads(
    server: RunningServer, knowledge_base_id: str
):
    server.build_index(knowledge_base_id, chunking=BREADCRUMB_INDEX)

    server.client.post(
        f"/knowledge-bases/{knowledge_base_id}/indexes/{BREADCRUMB_INDEX_ID}/default"
    ).raise_for_status()

    first = ask(server, knowledge_base_id).json()["chunks"][0]
    default: dict[str, Any] = next(
        index for index in server.indexes(knowledge_base_id) if index["is_default"]
    )
    assert first["text"] == "refunds.md \u203a Refunds\n\n# Refunds\n\nA refund takes five days."
    assert default["chunking"]["chunker"] == "whole_doc"


def test_a_deleted_index_leaves_the_other_index_ready(
    server: RunningServer, knowledge_base_id: str
):
    server.build_index(knowledge_base_id, chunking=BREADCRUMB_INDEX)

    server.client.delete(
        f"/knowledge-bases/{knowledge_base_id}/indexes/{BREADCRUMB_INDEX_ID}"
    ).raise_for_status()

    deleted = ask(server, knowledge_base_id, index_id=BREADCRUMB_INDEX_ID)
    assert deleted.status_code == 409
    assert ask(server, knowledge_base_id).status_code == 200
    assert [index["index_id"] for index in server.indexes(knowledge_base_id)] == ["default"]


def test_a_second_build_of_one_index_waits_for_the_first_one(
    server: RunningServer, lane: Lane, knowledge_base_id: str
):
    lane.answer_next("embeddings", ONE_VECTOR, delay_seconds=3)
    index_id = server.start_index_build(knowledge_base_id, chunking=BREADCRUMB_INDEX)

    with pytest.raises(JobFailedError, match="409"):
        server.start_index_build(knowledge_base_id, chunking=BREADCRUMB_INDEX)

    assert server.settled_index(knowledge_base_id, index_id)["status"] == "ready"
    assert len(server.indexes(knowledge_base_id)) == 2
