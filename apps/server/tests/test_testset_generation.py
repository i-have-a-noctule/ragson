import re
import time
from typing import override

import pytest
from fastapi.testclient import TestClient

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.errors import LanguageModelAuthenticationError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult, ToolCall
from ragson_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel
from ragson_server.agents.testset_generation.depth import DEPTH_PROFILES
from ragson_server.application.providers.errors import ModelCannotCallToolsError
from ragson_server.application.testset_generation import service as testset_generation_service
from ragson_server.composition import get_provider_factory, get_provider_selection_resolver
from ragson_server.infrastructure.app_database.schemas import (
    TestsetDepth,
    TestsetGenerationSummary,
)
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FakeProviderSelectionResolver,
    TestHarness,
    build_harness,
    write_demo_bundle,
)
from tests.test_api_e2e import make_client

OUTPUT_TOOL = "final_result"
BM25_PATH = "concepts/bm25.md"
BM25_QUOTE = "Ranking léxico Okapi BM25"
SETTLED_STATUSES = ("completed", "failed")
POLL_INTERVAL_SECONDS = 0.05
TIMEOUT_SECONDS = 15.0
SCRIPTED_CASE_COUNT = 5


def output_call(arguments: JsonObject) -> CompletionResult:
    return CompletionResult(
        content=None,
        tool_calls=(ToolCall(call_id="out", name=OUTPUT_TOOL, arguments=arguments),),
        usage=FAKE_USAGE,
    )


def bm25_case(question: str) -> JsonObject:
    return {
        "query_type": "single_hop_fact",
        "question": question,
        "expected_answer": "A lexical ranking function.",
        "expected_source_paths": [BM25_PATH],
        "evidence": [{"concept_path": BM25_PATH, "quote": BM25_QUOTE}],
    }


def scripted_generation_model() -> FakeLanguageModel:
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        output_call(
            {
                "plan": {
                    "summary": "Lexical facts plus one refusal.",
                    "quotas": [
                        {"query_type": "single_hop_fact", "count": 4, "rationale": "Baseline."},
                        {"query_type": "unanswerable", "count": 1, "rationale": "Refusal."},
                    ],
                }
            }
        ),
        output_call(
            {
                "cases": [
                    bm25_case(f"What kind of ranking is BM25, variant {position}?")
                    for position in range(4)
                ]
            }
        ),
        output_call(
            {
                "cases": [
                    {
                        "query_type": "unanswerable",
                        "question": "What is the parental leave policy?",
                        "expected_answer": "Unknown.",
                    }
                ]
            }
        ),
    ]
    return language_model


class FakeProviderFactory:
    def __init__(self, language_model: FakeLanguageModel) -> None:
        self.language_model_for_key = language_model

    async def language_model(self, key):
        return self.language_model_for_key


class ToolLessResolver(FakeProviderSelectionResolver):
    def resolve_tool_calling_language_model(self, selection):
        raise ModelCannotCallToolsError(model="text-only-model")


class FailingAuthenticationModel(FakeLanguageModel):
    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelAuthenticationError("the API key was rejected")


def generation_client(
    tmp_path, language_model: FakeLanguageModel, harness: TestHarness | None = None
) -> TestClient:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path, harness)
    client.app.dependency_overrides[get_provider_factory] = lambda: FakeProviderFactory(  # pyright: ignore[reportAttributeAccessIssue]
        language_model
    )
    return client


def wait_for_generation(client: TestClient, status_url: str) -> dict:
    deadline = time.monotonic() + TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        generation = client.get(status_url).json()
        if generation["status"] in SETTLED_STATUSES:
            return generation
        time.sleep(POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"{status_url} did not settle")


@pytest.fixture
def scripted_quick_depth(monkeypatch: pytest.MonkeyPatch) -> None:
    quick_profile = DEPTH_PROFILES[TestsetDepth.QUICK].model_copy(
        update={"case_count": SCRIPTED_CASE_COUNT}
    )
    monkeypatch.setattr(
        testset_generation_service,
        "DEPTH_PROFILES",
        {**DEPTH_PROFILES, TestsetDepth.QUICK: quick_profile},
    )


@pytest.mark.usefixtures("scripted_quick_depth")
def test_generation_saves_a_generated_testset_with_its_plan(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        submitted = client.post(
            "/testsets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "depth": "quick"},
        )
        assert submitted.status_code == 202
        generation = wait_for_generation(client, submitted.json()["status_url"])
        assert generation["status"] == "completed", generation["error"]
        assert (generation["depth"], generation["case_count"]) == ("quick", SCRIPTED_CASE_COUNT)
        assert (generation["cases_kept"], generation["cases_dropped"]) == (5, 0)
        assert generation["progress"] is None

        testset = client.get(f"/testsets/{generation['testset_id']}").json()
        assert testset["source"] == "generated"
        assert testset["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
        assert testset["description"] == "Lexical facts plus one refusal."
        assert [case["category"] for case in testset["cases"]] == [
            *["single_hop_fact"] * 4,
            "unanswerable",
        ]
        assert testset["cases"][0]["case_id"] == f"{DEMO_KNOWLEDGE_BASE_ID}-001"
        assert testset["generation"]["model"] == "fake-chat"
        assert testset["generation"]["depth"] == "quick"
        assert [quota["query_type"] for quota in testset["generation"]["plan"]["quotas"]] == [
            "single_hop_fact",
            "unanswerable",
        ]
        summaries = client.get("/testsets").json()
        assert any(summary["source"] == "generated" for summary in summaries)


def test_generation_rejects_a_model_that_cannot_call_tools(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    client.app.dependency_overrides[get_provider_selection_resolver] = ToolLessResolver  # pyright: ignore[reportAttributeAccessIssue]
    with client:
        response = client.post(
            "/testsets/generations", json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID}
        )
    assert response.status_code == 422
    assert "cannot call tools" in response.json()["detail"]


def test_generation_rejects_unknown_knowledge_bases_and_evicted_generations(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        unknown = client.post("/testsets/generations", json={"knowledge_base_id": "missing"})
        evicted = client.get("/testsets/generations/not-a-generation")
    assert unknown.status_code == 404
    assert evicted.status_code == 404
    assert "no longer running" in evicted.json()["detail"]


def test_generation_rejects_a_depth_above_the_case_cap_and_names_it(tmp_path):
    client = generation_client(
        tmp_path,
        scripted_generation_model(),
        build_harness(tmp_path, testset_generation_max_cases=60),
    )
    with client:
        too_many = client.post(
            "/testsets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "depth": "extensive"},
        )
        unknown_depth = client.post(
            "/testsets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "depth": "deep"},
        )
    assert too_many.status_code == 422
    assert "extensive depth writes 80 cases" in too_many.json()["detail"]
    assert unknown_depth.status_code == 422


def test_an_authentication_error_fails_the_generation_with_its_message(tmp_path):
    client = generation_client(tmp_path, FailingAuthenticationModel())
    with client:
        submitted = client.post(
            "/testsets/generations", json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID}
        )
        generation = wait_for_generation(client, submitted.json()["status_url"])
    assert generation["status"] == "failed"
    assert "API key was rejected" in generation["error"]
    assert generation["testset_id"] is None


def test_a_summary_saved_before_depths_reads_without_a_depth():
    stored_summary = {
        "connection_id": "openrouter",
        "model": "vendor/model",
        "plan": {"summary": "Facts.", "quotas": []},
        "cases_kept": 1,
        "cases_dropped": 0,
        "generated_at": "2026-10-22T00:00:00Z",
    }

    assert TestsetGenerationSummary.model_validate(stored_summary).depth is None


@pytest.mark.usefixtures("scripted_quick_depth")
def test_the_generations_list_names_the_knowledge_base_and_a_settled_one_can_not_cancel(
    tmp_path,
):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        submitted = client.post(
            "/testsets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "depth": "quick"},
        ).json()
        wait_for_generation(client, submitted["status_url"])
        listed = client.get("/testsets/generations").json()
        cancel = client.post(f"/testsets/generations/{submitted['generation_id']}/cancel")
        unknown = client.post("/testsets/generations/never-started/cancel")

    assert [generation["generation_id"] for generation in listed] == [submitted["generation_id"]]
    assert listed[0]["knowledge_base_name"]
    assert cancel.status_code == 409
    assert unknown.status_code == 404


@pytest.mark.usefixtures("scripted_quick_depth")
def test_the_stream_replays_the_events_of_a_settled_generation_then_says_settled(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        submitted = client.post(
            "/testsets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "depth": "quick"},
        ).json()
        wait_for_generation(client, submitted["status_url"])
        events_url = f"/testsets/generations/{submitted['generation_id']}/events"
        stream = client.get(events_url)
        third_event_id = re.findall(r"^id: (.+)$", stream_of(client, events_url), re.M)[2]
        resumed_stream = client.get(events_url, headers={"Last-Event-ID": third_event_id})
        unknown = client.get("/testsets/generations/never-started/events")

    assert stream.status_code == 200
    assert stream.headers["content-type"].startswith("text/event-stream")
    assert stream.text.count("event: generation") == 4
    assert '"kind":"plan_ready"' in stream.text
    assert '"kind":"saved"' in stream.text
    assert stream.text.rstrip().endswith("data: {}")
    assert "event: settled" in stream.text
    assert resumed_stream.text.count("event: generation") == 1
    assert unknown.status_code == 404


def stream_of(client: TestClient, events_url: str) -> str:
    return client.get(events_url).text
