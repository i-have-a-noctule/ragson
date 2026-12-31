"""An experiment whose provider account pauses.

Catches:
- a plan limit that counts as wrong answers, so the comparison names a false winner
- an experiment that goes on and fails call by call after the plan limit
- a stop that does not say its cause
- a resume that pays again for an answer that is there, or that leaves one out
- a resume with another answer model or another judge, which is a false comparison
- two resumes at once, which pay twice for each missing answer
"""

from collections.abc import Callable
from typing import Any

import pytest

from ragson_testkit.chatgpt_account import ChatGPTAccount
from ragson_testkit.server import PROVIDER_CONNECTION_ID, JsonObject, RunningServer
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


@pytest.fixture
def stopped_id(
    server: RunningServer, chatgpt_account: ChatGPTAccount, comparison: dict[str, Any]
) -> str:
    """One answer of the API model is there and the other three are missing."""
    chatgpt_account.reach_plan_limit_once()
    return str(server.run_experiment(**comparison)["experiment_id"])


def test_a_resume_after_a_restart_asks_only_for_the_missing_answers(
    server: RunningServer, lane: Lane, stopped_id: str
):
    server.restart()
    api_calls = len(lane.requests_to("chat/completions"))
    plan_calls = len(lane.requests_to("chatgpt/responses"))
    judge_calls = len(lane.requests_to("systemone"))

    server.client.post(f"/experiments/{stopped_id}/resume").raise_for_status()

    resumed: dict[str, Any] = server.settled_experiment(stopped_id)
    report = server.client.get(f"/experiments/{stopped_id}/report").json()
    assert resumed["status"] == "completed"
    assert resumed["stopped_reason"] is None
    assert run_statuses(resumed) == ["done", "done", "done", "done"]
    assert len(lane.requests_to("chat/completions")) == api_calls + 1
    assert len(lane.requests_to("chatgpt/responses")) == plan_calls + 2
    assert len(lane.requests_to("systemone")) == judge_calls + 3
    assert resumed["judge"]["judged_answer_count"] == 4
    assert report["verdict"]["best_contender_id"] == "plan"


def test_a_second_resume_is_refused(server: RunningServer, lane: Lane, stopped_id: str):
    lane.answer_next("chat/completions", {}, delay_seconds=3)
    server.client.post(f"/experiments/{stopped_id}/resume").raise_for_status()

    during = server.client.post(f"/experiments/{stopped_id}/resume")
    server.settled_experiment(stopped_id)
    after = server.client.post(f"/experiments/{stopped_id}/resume")

    assert (during.status_code, after.status_code) == (409, 409)
    assert "still running" in during.json()["detail"]
    assert "no missing answer" in after.json()["detail"]


@pytest.mark.parametrize(
    ("role", "model", "cause"),
    [
        ("rerank", "other-rerank", "started with another model for rerank"),
        ("decision", "other-judge", "the judge is not the one that scored its answers"),
    ],
)
def test_a_resume_with_another_model_is_refused(
    server: RunningServer, stopped_id: str, role: str, model: str, cause: str
):
    selection = {"connection_id": PROVIDER_CONNECTION_ID, "model": model}
    server.client.put(
        "/providers/defaults", json={"defaults": {role: selection}}
    ).raise_for_status()

    refused = server.client.post(f"/experiments/{stopped_id}/resume")

    assert refused.status_code == 409
    assert cause in refused.json()["detail"]
    assert server.settled_experiment(stopped_id)["status"] == "cancelled"
