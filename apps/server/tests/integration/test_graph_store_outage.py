"""The server while its graph store is down.

Catches:
- a stopped graph store that stops the questions and the screens that read no graph
- a stopped graph store that the health check does not report
"""

from collections.abc import Callable
from pathlib import Path

import pytest

from ragson_testkit.server import RunningServer

KNOWLEDGE_BASE_INDEX = """---
okf_version: "0.1"
---
# Index

* [Refunds](refunds.md) - The refund rules
"""
REFUND_POLICY = """---
type: policy
title: Refunds
---
# Refunds

A refund takes five days.
"""


def write_knowledge_base(directory: Path) -> None:
    directory.mkdir(parents=True)
    (directory / "index.md").write_text(KNOWLEDGE_BASE_INDEX, encoding="utf-8")
    (directory / "refunds.md").write_text(REFUND_POLICY, encoding="utf-8")


@pytest.fixture
def knowledge_base_id(unique_name: Callable[[str], str]) -> str:
    return unique_name("refunds")


@pytest.fixture
def server_without_its_graph_store(
    stack, relay_to, start_server, knowledge_base_id: str
) -> RunningServer:
    """The server indexed a knowledge base, then it started again with its graph store down."""
    relay = relay_to(stack.address("memgraph", 7687))
    server = start_server({"MEMGRAPH_URI": f"bolt://{relay.address}"})
    write_knowledge_base(server.data_directory / "knowledge_bases" / knowledge_base_id)
    server.client.post(f"/knowledge-bases/{knowledge_base_id}/ingest", json={}).raise_for_status()
    relay.stop()
    server.restart()
    return server


def test_a_question_that_reads_no_graph_gets_its_answer(
    server_without_its_graph_store: RunningServer, knowledge_base_id: str
) -> None:
    client = server_without_its_graph_store.client

    health = client.get("/health")
    indexes = client.get(f"/knowledge-bases/{knowledge_base_id}/indexes")
    answer = client.post(
        "/rag/execute",
        json={
            "query": "How long does a refund take?",
            "strategy": "simple",
            "knowledge_base_ids": [knowledge_base_id],
        },
    )

    assert (health.json()["status"], health.json()["graph_store"]) == ("degraded", False)
    assert [index["status"] for index in indexes.json()] == ["ready"]
    assert answer.status_code == 200
    assert [chunk["concept_path"] for chunk in answer.json()["chunks"]] == ["refunds.md"]
