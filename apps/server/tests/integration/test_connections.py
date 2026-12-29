"""The connections that a user adds and edits.

Catches:
- an edit of a connection that breaks the index build that uses it
- an edited key that new calls do not use
- an API key that a response or the log shows
"""

from collections.abc import Callable
from typing import Any

import pytest

from ragson_testkit.server import RunningServer
from ragson_testkit.stack import TestStack
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

FIRST_KEY = "sk-first-secret-4f1c"
SECOND_KEY = "sk-second-secret-9b2e"


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({"EMBEDDING_BATCH_SIZE": "1"})


@pytest.fixture
def knowledge_base_id(server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(
        knowledge_base_id,
        {"refunds.md": "A refund takes five days.", "shipping.md": "Shipping costs four euros."},
    )
    return knowledge_base_id


@pytest.fixture
def provider_connection_id(server: RunningServer, lane: Lane) -> str:
    created = server.client.post(
        "/providers/connections",
        json={
            "provider_type": "openai_compatible",
            "display_name": "Team provider",
            "enabled_capabilities": ["embedding"],
            "settings": {"api_base": lane.base_url(), "embedding_models": "topic-embedding"},
            "secrets": {"api_key": FIRST_KEY},
        },
    )
    return str(created.raise_for_status().json()["connection_id"])


async def wait_for_embeddings(lane: Lane) -> None:
    async def are_asked() -> bool:
        return len(lane.requests_to("embeddings")) > 0

    await wait_until(are_asked, waits_for="the first embedding")


async def test_a_build_finishes_when_the_user_edits_its_connections(
    server: RunningServer,
    lane: Lane,
    stack: TestStack,
    knowledge_base_id: str,
    provider_connection_id: str,
):
    store = server.client.post(
        "/infrastructure/connections",
        json={
            "infrastructure_type": "qdrant",
            "display_name": "Team store",
            "settings": {"url": f"http://{stack.address('qdrant', 6333)}"},
        },
    )
    store_connection_id = store.raise_for_status().json()["connection_id"]
    one_vector: dict[str, Any] = {
        "object": "list",
        "data": [{"object": "embedding", "index": 0, "embedding": [1, 0, 0.1]}],
    }
    lane.answer_next("embeddings", one_vector, delay_seconds=3)
    index_id = server.start_index_build(
        knowledge_base_id,
        embedding={"connection_id": provider_connection_id, "model": "topic-embedding"},
        vector_store_connection_id=store_connection_id,
    )
    await wait_for_embeddings(lane)

    server.client.patch(
        f"/providers/connections/{provider_connection_id}",
        json={"secrets": {"api_key": SECOND_KEY}},
    ).raise_for_status()
    server.client.patch(
        f"/infrastructure/connections/{store_connection_id}", json={"display_name": "Our store"}
    ).raise_for_status()

    assert server.settled_index(knowledge_base_id, index_id)["status"] == "ready"


def test_the_next_call_uses_the_edited_key(
    server: RunningServer, lane: Lane, knowledge_base_id: str, provider_connection_id: str
):
    server.client.patch(
        f"/providers/connections/{provider_connection_id}",
        json={"secrets": {"api_key": SECOND_KEY}},
    ).raise_for_status()

    server.build_index(
        knowledge_base_id,
        embedding={"connection_id": provider_connection_id, "model": "topic-embedding"},
    )

    last_call = lane.requests_to("embeddings")[-1]
    assert last_call.headers["Authorization"] == f"Bearer {SECOND_KEY}"


def test_no_response_and_no_log_line_shows_a_key(
    server: RunningServer, lane: Lane, provider_connection_id: str
):
    # This address repeats the key in its error, as some providers do.
    edited = server.client.patch(
        f"/providers/connections/{provider_connection_id}",
        json={
            "settings": {
                "api_base": lane.base_url("unauthorized"),
                "embedding_models": "topic-embedding",
            }
        },
    )
    tested = server.client.post(f"/providers/connections/{provider_connection_id}/test")
    listed = server.client.get("/providers/connections")
    refused = server.client.post(
        "/providers/connections",
        json={"provider_type": "openai", "secrets": {"api_key": FIRST_KEY}},
    )

    assert refused.status_code == 422
    assert edited.json()["secret_hints"]["api_key"]
    shown = "\n".join([edited.text, tested.text, listed.text, refused.text, server.log])
    assert FIRST_KEY not in shown
