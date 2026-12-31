"""An experiment whose provider account pauses.

Catches:
- a plan limit that counts as wrong answers, so the comparison names a false winner
- an experiment that goes on and fails call by call after the plan limit
- a stop that does not say its cause
"""

from collections.abc import Callable
from typing import Any

import pytest

from ragson_testkit.chatgpt_account import ChatGPTAccount
from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.wiremock import Lane

QUESTIONS: list[JsonObject] = [
    {"question": "How long does a refund take?", "expected_answer": "Five days."},
    {"question": "When does a refund arrive?", "expected_answer": "After five days."},
]
PLAN_MODEL = "gpt-5.4-mini"


@pytest.fixture
def server(
    start_server: Callable[..., RunningServer], chatgpt_account: ChatGPTAccount
) -> RunningServer:
    return start_server(chatgpt_account.settings)


@pytest.fixture
def comparison(
    server: RunningServer, chatgpt_account: ChatGPTAccount, unique_name: Callable[[str], str]
) -> dict[str, Any]:
    """An API model against a plan on two questions, one run after the other."""
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)
    plan: JsonObject = {
        "llm": {"connection_id": chatgpt_account.connect_to(server), "model": PLAN_MODEL}
    }
    return {
        "knowledge_base": knowledge_base_id,
        "testset": server.create_testset(knowledge_base_id, QUESTIONS),
        "contenders": {"api": "careless", "plan": PLAN_MODEL},
        "contender_options": {"plan": {"providers": plan}},
        "max_concurrent_runs": 1,
    }


def run_statuses(experiment: dict[str, Any]) -> list[str]:
    return [run["status"] for case in experiment["cases"] for run in case["runs"]]


def test_a_plan_limit_stops_the_experiment_and_keeps_its_answers(
    server: RunningServer, lane: Lane, chatgpt_account: ChatGPTAccount, comparison: dict[str, Any]
):
    chatgpt_account.reach_plan_limit_once()

    stopped: dict[str, Any] = server.run_experiment(**comparison)

    assert stopped["status"] == "cancelled"
    assert stopped["stopped_reason"] == "Your ChatGPT plan limit was reached."
    assert run_statuses(stopped) == ["done", "cancelled", "cancelled", "cancelled"]
    assert stopped["scorecards"] == []
    assert stopped["judge"]["judged_answer_count"] == 1
    assert len(lane.requests_to("chatgpt/responses")) == 1
