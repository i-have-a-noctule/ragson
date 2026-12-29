"""One question to each architecture, on the real stores.

Catches:
- an architecture that cannot run with the stores and models of a normal setup
- a retriever that returns the passage of another subject first
- an answer with no evidence that reads as a normal answer
- an Entity graph question that runs before its graph is ready
"""

from collections.abc import Callable
from typing import Any
from uuid import uuid4

import httpx
import pytest

from ragson_testkit.server import RunningServer

ARCHITECTURES = [
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
    "entity_graph",
    "agentic",
]
FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


@pytest.fixture(scope="module")
def knowledge_base_id(running_server: RunningServer) -> str:
    # Each worker has its own server, and all of them write to one Qdrant.
    knowledge_base_id = f"architectures_{uuid4().hex[:8]}"
    running_server.publish_documents(knowledge_base_id, FILES)
    running_server.build_index(knowledge_base_id)
    running_server.build_entity_graph(knowledge_base_id, "default")
    return knowledge_base_id


def ask(
    server: RunningServer, knowledge_base_id: str, strategy: str, **options: Any
) -> httpx.Response:
    return server.client.post(
        "/rag/execute",
        json={
            "query": "How long does a refund take?",
            "strategy": strategy,
            "knowledge_base_ids": [knowledge_base_id],
            **options,
        },
    )


@pytest.mark.parametrize("strategy", ARCHITECTURES)
def test_an_architecture_answers_from_the_right_passage(
    running_server: RunningServer, knowledge_base_id: str, strategy: str
):
    result = ask(running_server, knowledge_base_id, strategy).json()

    assert result["answer"] == "Refunds take five days [policies/refunds.md]."
    assert result["chunks"][0]["concept_path"] == "refunds.md.md"
    assert not result["refused"]


@pytest.mark.parametrize("strategy", ARCHITECTURES)
def test_an_architecture_with_no_evidence_marks_its_answer_as_refused(
    running_server: RunningServer, knowledge_base_id: str, strategy: str
):
    result = ask(
        running_server,
        knowledge_base_id,
        strategy,
        concept_filter={"tags": ["a tag that no document has"]},
    ).json()

    assert result["refused"]
    assert result["chunks"] == []
    assert result["answer"] == "This is not covered by the knowledge base."


def test_an_entity_graph_question_waits_for_the_graph(
    running_server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("no_graph")
    running_server.publish_documents(knowledge_base_id, FILES)
    running_server.build_index(knowledge_base_id)

    response = ask(running_server, knowledge_base_id, "entity_graph")

    assert response.status_code == 409
    assert "entity graph" in response.json()["detail"].lower()
