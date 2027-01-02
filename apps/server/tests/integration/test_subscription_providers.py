"""OpenCode Go and Ollama Cloud on the real server, from a key to a comparison.

Catches:
- a call that hides its client behind another name, which can close the account of the user
- an answer of a plan with no cost, or whose cost reads as money that was paid
- an answer, a judge or a search at the plan limit that counts as a wrong answer
- a wrong key that passes the connection test, that costs a call, or that the message shows
- more answers at a time than Ollama Cloud runs, in an experiment or in a re-score
- a re-score at the plan limit that asks again for each answer, or that damages the scores
- a test set that fails at a short rate limit of Ollama Cloud, which looks like its plan limit
- a key with a line break or a hidden character that shows in an error or breaks the test
- an install without these plans that still asks their public lists
"""

from collections.abc import Callable
from importlib.metadata import version
from typing import Any

import pytest

from ragson_testkit.server import PROVIDER_CONNECTION_ID, JsonObject, RunningServer
from ragson_testkit.wiremock import Lane

OPENCODE = "env:opencode_go"
OLLAMA = "env:ollama_cloud"
SLOW_MILLISECONDS = 500
API_KEY = "plan-key-4711"
PLAN_NAMES = {OPENCODE: "OpenCode Go", OLLAMA: "Ollama Cloud"}
PLAN_LIMITS: dict[str, tuple[int, JsonObject]] = {
    OPENCODE: (
        429,
        {
            "type": "error",
            "error": {"type": "GoUsageLimitError", "message": "5-hour usage limit reached."},
        },
    ),
    OLLAMA: (402, {"error": "you have no credits left"}),
}


def plan_settings(lane: Lane, scenario: str = "ok") -> dict[str, str]:
    return {
        "OPENCODE_GO_API_BASE": f"{lane.root_url(scenario)}/opencode",
        "OLLAMA_CLOUD_API_BASE": lane.root_url(scenario),
        "MODELS_DEV_BASE": lane.root_url("empty"),
        "FETCH_SUBSCRIPTION_MODEL_CATALOG": "true",
    }


@pytest.fixture
def server(start_server: Callable[..., RunningServer], lane: Lane) -> RunningServer:
    return start_server(
        {**plan_settings(lane), "OPENCODE_API_KEY": API_KEY, "OLLAMA_API_KEY": API_KEY}
    )


@pytest.fixture
def comparison(server: RunningServer, unique_name: Callable[[str], str]) -> dict[str, Any]:
    """One contender and one question. A test chooses which connection runs each role."""
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    return {
        "knowledge_base": knowledge_base_id,
        "testset": server.create_testset(
            knowledge_base_id,
            [{"question": "How long does a refund take?", "expected_answer": "Five days."}],
        ),
        "contenders": {"plan": "careful"},
    }


def use_connection(server: RunningServer, role: str, connection_id: str, model: str) -> None:
    selection = {"connection_id": connection_id, "model": model}
    server.client.put(
        "/providers/defaults", json={"defaults": {role: selection}}
    ).raise_for_status()


def reach_plan_limit(lane: Lane, connection_id: str, route: str, refused_calls: int) -> None:
    status, body = PLAN_LIMITS[connection_id]
    for _ in range(refused_calls):
        lane.answer_next(route, body, status=status)


def answers_of(connection_id: str) -> dict[str, JsonObject]:
    return {"plan": {"providers": {"llm": {"connection_id": connection_id, "model": "careful"}}}}


def test_an_answer_of_opencode_go_names_ragson_and_shows_an_estimated_cost(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    use_connection(server, "embedding", OPENCODE, "topic-embedding")
    server.build_index(comparison["knowledge_base"])

    experiment: dict[str, Any] = server.run_experiment(
        **comparison, contender_options=answers_of(OPENCODE)
    )

    (call,) = lane.requests_to("opencode/openai/v1/chat/completions")
    (scorecard,) = experiment["scorecards"]
    assert call.headers["User-Agent"] == f"ragson/{version('ragson-server')}"
    assert call.headers["x-opencode-session"]
    assert call.headers["Authorization"] == f"Bearer {API_KEY}"
    # 23 input tokens at 1,000 USD and 5 output tokens at 2,000 USD for each million.
    assert scorecard["metrics"]["cost_usd"]["mean"] == pytest.approx(0.033)
    assert scorecard["cost_is_estimated"] is True


@pytest.mark.parametrize(
    ("role", "connection_id", "model", "route", "refused_calls"),
    [
        ("llm", OPENCODE, "careful", "chat/completions", 1),
        ("decision", OPENCODE, "topic-judge", "systemone", 1),
        # The first refused call is the warm-up of the experiment, which has no answer to lose.
        ("embedding", OPENCODE, "topic-embedding", "embeddings", 2),
        ("llm", OLLAMA, "careful", "chat/completions", 1),
        ("decision", OLLAMA, "topic-judge", "systemone", 1),
    ],
)
def test_a_plan_limit_pauses_the_experiment_and_resume_ends_it(
    server: RunningServer,
    lane: Lane,
    comparison: dict[str, Any],
    role: str,
    connection_id: str,
    model: str,
    route: str,
    refused_calls: int,
):
    use_connection(server, role, connection_id, model)
    server.build_index(comparison["knowledge_base"])
    contender = answers_of(connection_id if role == "llm" else PROVIDER_CONNECTION_ID)
    reach_plan_limit(lane, connection_id, route, refused_calls)

    stopped: dict[str, Any] = server.run_experiment(**comparison, contender_options=contender)
    path = f"/experiments/{stopped['experiment_id']}"
    server.client.post(f"{path}/resume").raise_for_status()
    resumed: dict[str, Any] = server.settled_experiment(stopped["experiment_id"])

    assert (stopped["status"], stopped["scorecards"]) == ("cancelled", [])
    assert (
        f"Your {PLAN_NAMES[connection_id]} subscription can not run more calls"
        in stopped["stopped_reason"]
    )
    assert resumed["status"] == "completed"
    assert resumed["cases"][0]["runs"][0]["status"] == "done"


def most_slow_calls_at_once(lane: Lane) -> int:
    calls = [(start, end) for start, end in lane.call_times() if end - start >= SLOW_MILLISECONDS]
    return max(sum(start <= moment < end for start, end in calls) for moment, _ in calls)


def test_ollama_cloud_runs_three_answers_at_a_time_and_scores_three_again(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    use_connection(server, "decision", OLLAMA, "topic-judge")
    server.build_index(comparison["knowledge_base"])
    questions: list[JsonObject] = [
        {"question": f"How long does refund {number} take?", "expected_answer": "Five days."}
        for number in range(7)
    ]
    comparison["testset"] = server.create_testset(comparison["knowledge_base"], questions)
    lane.pace("chat/completions", median_milliseconds=600, sigma=0.01)

    experiment: dict[str, Any] = server.run_experiment(
        **comparison, contender_options=answers_of(OLLAMA)
    )
    answered_at_once = most_slow_calls_at_once(lane)
    lane.pace("systemone", median_milliseconds=600, sigma=0.01)
    server.client.post(f"/experiments/{experiment['experiment_id']}/rescore").raise_for_status()
    server.settled_experiment(experiment["experiment_id"])

    assert answered_at_once == 3
    assert most_slow_calls_at_once(lane) == 3


def test_a_plan_limit_stops_a_re_score_and_keeps_the_scores(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    use_connection(server, "decision", OPENCODE, "topic-judge")
    server.build_index(comparison["knowledge_base"])
    questions: list[JsonObject] = [
        {"question": "How long does a refund take?", "expected_answer": "Five days."},
        {"question": "When does a refund arrive?", "expected_answer": "After five days."},
    ]
    comparison["testset"] = server.create_testset(comparison["knowledge_base"], questions)
    experiment: dict[str, Any] = server.run_experiment(
        **comparison, contender_options=answers_of(OPENCODE), max_concurrent_runs=1
    )
    judged = len(lane.requests_to("systemone"))
    reach_plan_limit(lane, OPENCODE, "systemone", refused_calls=1)

    server.client.post(f"/experiments/{experiment['experiment_id']}/rescore").raise_for_status()

    rescored: dict[str, Any] = server.settled_experiment(experiment["experiment_id"])
    assert "Your OpenCode Go subscription can not run more calls" in rescored["rescore_error"]
    assert rescored["status"] == "completed"
    assert rescored["scorecards"] == experiment["scorecards"]
    assert len(lane.requests_to("systemone")) == judged + 1


@pytest.mark.parametrize("connection_id", [OPENCODE, OLLAMA])
def test_a_wrong_key_fails_the_connection_test_with_no_model_call(
    start_server: Callable[..., RunningServer], lane: Lane, connection_id: str
):
    server = start_server(
        {
            **plan_settings(lane, "unauthorized"),
            "OPENCODE_API_KEY": API_KEY,
            "OLLAMA_API_KEY": API_KEY,
        }
    )

    tested = server.client.post(f"/providers/connections/{connection_id}/test", json={"models": {}})

    assert tested.json()["state"] == "failing"
    assert "401" in tested.text
    assert API_KEY not in tested.text + server.log
    assert lane.requests_to("chat/completions") == []
    assert lane.requests_to("systemone") == []


def test_a_test_set_waits_for_a_rate_limit_of_ollama_cloud(
    start_server: Callable[..., RunningServer], lane: Lane, unique_name: Callable[[str], str]
):
    server = start_server(
        {
            **plan_settings(lane),
            "OLLAMA_API_KEY": API_KEY,
            "PROVIDER_MAX_ATTEMPTS": "1",
            "TESTSET_GENERATION_RATE_LIMIT_WAIT_SECONDS": "[1]",
        }
    )
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)
    lane.fail_once("chat/completions", status=429)
    generation = server.client.post(
        "/testsets/generations",
        json={
            "knowledge_base_id": knowledge_base_id,
            "depth": "quick",
            "language_model": {"connection_id": OLLAMA, "model": "careful"},
        },
    )
    path = f"/testsets/generations/{generation.raise_for_status().json()['generation_id']}"

    stream = server.client.get(f"{path}/events").text

    assert stream.count("rate_limit_wait") == 1
    assert len(lane.requests_to("chat/completions")) > 1


@pytest.mark.parametrize("typed_key", [f"{API_KEY}\n", f"{API_KEY}\n{API_KEY}", f"{API_KEY}\u200b"])
def test_a_badly_pasted_key_never_shows_and_never_breaks_the_test(
    start_server: Callable[..., RunningServer], lane: Lane, typed_key: str
):
    server = start_server(plan_settings(lane, "unauthorized"))
    created = server.client.post(
        "/providers/connections",
        json={
            "provider_type": "opencode_go",
            "display_name": "Go",
            "enabled_capabilities": ["llm"],
            "secrets": {"api_key": typed_key},
        },
    )
    connection_id = created.raise_for_status().json()["connection_id"]

    tested = server.client.post(f"/providers/connections/{connection_id}/test", json={})

    assert tested.json()["state"] == "failing"
    assert API_KEY not in tested.text + server.log


def test_a_server_without_the_plans_asks_no_public_list(
    start_server: Callable[..., RunningServer], lane: Lane
):
    server = start_server(plan_settings(lane))

    types = {row["provider_type"] for row in server.client.get("/providers/types").json()["types"]}

    assert {"opencode_go", "ollama_cloud"} <= types
    assert lane.requests_to("models") == []
    assert lane.requests_to("api/tags") == []
