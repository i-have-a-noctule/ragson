"""The core of the product: two contenders on one testset, and one verdict.

Catches:
- a broken wire between a connection, a role and a provider call
- a report that names the wrong winner
- a contender that searches the index of another contender
- a score that no screen can explain, because the audit of the answer is empty
"""

from collections.abc import Callable
from typing import Any

import pytest

from ragson_testkit.server import RunningServer

FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


@pytest.fixture
def refund_knowledge_base(running_server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("refunds")
    running_server.publish_documents(knowledge_base_id, FILES)
    running_server.build_index(knowledge_base_id)
    return knowledge_base_id


@pytest.fixture
def refund_testset(running_server: RunningServer, refund_knowledge_base: str) -> str:
    return running_server.create_testset(
        refund_knowledge_base,
        [
            {
                "question": "How long does a refund take?",
                "expected_answer": "A refund takes five days.",
                "expected_source_paths": ["refunds.md.md"],
            }
        ],
    )


def first_passages(experiment: dict[str, Any]) -> dict[str, str]:
    return {
        run["contender_id"]: run["result"]["chunks"][0]["text"]
        for run in experiment["cases"][0]["runs"]
    }


def test_the_contender_with_the_right_answers_wins(
    running_server: RunningServer, refund_knowledge_base: str, refund_testset: str
):
    experiment = running_server.run_experiment(
        knowledge_base=refund_knowledge_base,
        testset=refund_testset,
        contenders={"baseline": "careless", "challenger": "careful"},
    )

    report = running_server.client.get(f"/experiments/{experiment['experiment_id']}/report").json()
    assert report["verdict"]["best_contender_id"] == "challenger"
    assert {row["contender_id"]: row["right_answers"] for row in report["verdict"]["rows"]} == {
        "challenger": 1,
        "baseline": 0,
    }


def test_each_contender_searches_its_own_index(
    running_server: RunningServer, refund_knowledge_base: str, refund_testset: str
):
    index = running_server.build_index(
        refund_knowledge_base, chunking={"chunker": "whole_doc", "include_breadcrumb": True}
    )

    experiment = running_server.run_experiment(
        knowledge_base=refund_knowledge_base,
        testset=refund_testset,
        contenders={"plain": "careful", "breadcrumb": "careful"},
        contender_options={"breadcrumb": {"index_id": index["index_id"]}},
    )

    assert first_passages(experiment) == {
        "plain": "# Refunds\n\nA refund takes five days.",
        "breadcrumb": "refunds.md \u203a Refunds\n\n# Refunds\n\nA refund takes five days.",
    }


def test_the_audit_of_an_answer_shows_what_each_step_wrote(
    running_server: RunningServer, refund_knowledge_base: str, refund_testset: str
):
    experiment: dict[str, Any] = running_server.run_experiment(
        knowledge_base=refund_knowledge_base,
        testset=refund_testset,
        contenders={"only": "careful"},
    )

    case_id = experiment["cases"][0]["case"]["case_id"]
    audit = running_server.client.get(
        f"/experiments/{experiment['experiment_id']}/cases/{case_id}/runs/only/audit"
    ).json()
    _, retrieval, prompt, answer = audit["stages"]
    assert [passage["concept_path"] for passage in retrieval["passages"]] == [
        "refunds.md.md",
        "shipping.md.md",
    ]
    assert "A refund takes five days." in prompt["prompt"]["data"]
    assert (answer["model"], answer["answer"]) == ("careful", audit["answer"])
    assert audit["correctness"] == 0.95
