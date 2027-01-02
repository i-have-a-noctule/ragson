"""The life of an index: rebuild, make default, delete and two builds at once.

Catches:
- a provider failure during a rebuild that leaves a knowledge base with no index
- a chunk preview that counts only the documents of its page, or shows no text for them
- a provider failure that the user reads as "Internal Server Error"
- a failed rebuild that takes a working index out of the pickers, or shows the cut of the new one
- a rebuild that leaves its temporary collections in the stores
- an added document that no search finds, or that pays for the old documents again
- a default index that is still the old one after Make default
- two builds of one index at the same time, which pay twice
- a delete that removes another index
- an index that leaves the list for a moment when its build ends during the read
"""

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from ragson_sdk.chunking.schemas import WholeDocumentChunking
from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexBuild, IndexStatus
from ragson_server.application.indexes.service import list_indexes
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.infrastructure.catalogs.schemas import InfrastructureType
from ragson_testkit.server import JobFailedError, RunningServer
from ragson_testkit.wiremock import Lane

FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


@pytest.fixture
def lane(running_lane: Lane) -> Lane:
    return running_lane


@pytest.fixture
def server(running_server: RunningServer) -> RunningServer:
    return running_server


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
    """This architecture reads the vector copy and the keyword copy of the index."""
    return server.ask(knowledge_base_id, strategy="hybrid_bm25", **options)


def fail_both_documents(lane: Lane) -> None:
    """A build sends its two documents at once, and each request has two attempts."""
    for _attempt in range(4):
        lane.fail_once("embeddings", status=500)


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


def test_a_failed_rebuild_shows_its_error_on_the_old_index_until_a_rebuild_succeeds(
    server: RunningServer, lane: Lane, knowledge_base_id: str
):
    fail_both_documents(lane)

    server.start_index_build(
        knowledge_base_id, chunking={"chunker": "whole_doc"}, replace_default=True
    )
    failed: dict[str, Any] = server.settled_index(knowledge_base_id, "default")
    rebuild(server, knowledge_base_id).raise_for_status()
    rebuilt: dict[str, Any] = server.settled_index(knowledge_base_id, "default")

    assert (failed["status"], failed["chunker"]) == ("ready", "recursive")
    assert "one-time fault" in failed["error"]
    assert (rebuilt["status"], rebuilt["error"]) == ("ready", None)


async def test_a_rebuild_leaves_only_the_new_index(
    server: RunningServer, knowledge_base_id: str, vector_store: QdrantVectorStore
):
    before = await collections_of(vector_store, knowledge_base_id)

    report = rebuild(server, knowledge_base_id).json()

    assert (report["rebuilt"], report["chunks_upserted"]) == (True, 2)
    assert await collections_of(vector_store, knowledge_base_id) == before
    assert ask(server, knowledge_base_id).json()["chunks"][0]["concept_path"] == "refunds.md.md"


def test_a_chunk_preview_shows_one_page_and_counts_every_document(
    server: RunningServer, knowledge_base_id: str
):
    preview = (
        server.client.post(
            f"/knowledge-bases/{knowledge_base_id}/chunking-preview",
            json={"chunking": {"chunker": "whole_doc"}, "page": 2, "documents_per_page": 1},
        )
        .raise_for_status()
        .json()
    )

    [shown] = preview["documents"]
    assert shown["concept_path"] == "shipping.md.md"
    assert "The shipping cost is flat." in shown["chunks"][0]["text"]
    assert [(document["concept_path"], document["chunks"]) for document in preview["outline"]] == [
        ("refunds.md.md", 1),
        ("shipping.md.md", 1),
    ]
    assert preview["knowledge_base_summary"]["chunks"] == 2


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


async def test_an_index_stays_listed_when_its_build_ends_during_the_read(
    vector_store: QdrantVectorStore, unique_name: Callable[[str], str]
):
    target = VectorStoreTarget(
        connection_id="env:qdrant",
        display_name="Qdrant",
        infrastructure_type=InfrastructureType.QDRANT,
        is_active=True,
        store=vector_store,
    )
    build = IndexBuild(
        knowledge_base_id=unique_name("refunds"),
        index_id="whole-doc",
        embedding_model="topic-embedding",
        vector_store_connection_id=target.connection_id,
        chunking=WholeDocumentChunking(),
    )

    async def end_the_build() -> None:
        build.status = IndexStatus.READY

    registry = IndexBuildRegistry()
    # The task runs at the first request to the store, after the list started.
    registry.track(build, end_the_build())
    indexes = await list_indexes(
        build.knowledge_base_id,
        target,
        build.embedding_model,
        registry,
        default_embedding_model=None,
    )

    assert build.status is IndexStatus.READY
    assert [(index.index_id, index.status) for index in indexes] == [
        ("whole-doc", IndexStatus.BUILDING)
    ]
