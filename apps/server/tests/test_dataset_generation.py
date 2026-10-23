import time

from fastapi.testclient import TestClient
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_sdk.language_models.errors import LanguageModelAuthenticationError
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult, ToolCall
from rag_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel
from rag_server.application.providers.errors import ModelCannotCallToolsError
from rag_server.composition import get_provider_factory, get_provider_selection_resolver
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FakeProviderSelectionResolver,
    write_demo_bundle,
)
from tests.test_api_e2e import make_client

OUTPUT_TOOL = "final_result"
BM25_PATH = "concepts/bm25.md"
BM25_QUOTE = "Ranking léxico Okapi BM25"
SETTLED_STATUSES = ("completed", "failed")
POLL_INTERVAL_SECONDS = 0.05
TIMEOUT_SECONDS = 15.0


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

    def language_model(self, key):
        return self.language_model_for_key


class ToolLessResolver(FakeProviderSelectionResolver):
    def resolve_tool_calling_language_model(self, selection):
        raise ModelCannotCallToolsError(model="text-only-model")


class FailingAuthenticationModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelAuthenticationError("the API key was rejected")


def generation_client(tmp_path, language_model: FakeLanguageModel) -> TestClient:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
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


def test_generation_saves_a_generated_dataset_with_its_plan(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        submitted = client.post(
            "/datasets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "case_count": 5},
        )
        assert submitted.status_code == 202
        generation = wait_for_generation(client, submitted.json()["status_url"])
        assert generation["status"] == "completed", generation["error"]
        assert (generation["cases_kept"], generation["cases_dropped"]) == (5, 0)
        assert generation["progress"] is None

        dataset = client.get(f"/datasets/{generation['dataset_id']}").json()
        assert dataset["source"] == "generated"
        assert dataset["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
        assert dataset["description"] == "Lexical facts plus one refusal."
        assert [case["category"] for case in dataset["cases"]] == [
            *["single_hop_fact"] * 4,
            "unanswerable",
        ]
        assert dataset["cases"][0]["case_id"] == f"{DEMO_KNOWLEDGE_BASE_ID}-001"
        assert dataset["generation"]["model"] == "fake-chat"
        assert [quota["query_type"] for quota in dataset["generation"]["plan"]["quotas"]] == [
            "single_hop_fact",
            "unanswerable",
        ]
        summaries = client.get("/datasets").json()
        assert any(summary["source"] == "generated" for summary in summaries)


def test_generation_rejects_a_model_that_cannot_call_tools(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    client.app.dependency_overrides[get_provider_selection_resolver] = ToolLessResolver  # pyright: ignore[reportAttributeAccessIssue]
    with client:
        response = client.post(
            "/datasets/generations", json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID}
        )
    assert response.status_code == 422
    assert "cannot call tools" in response.json()["detail"]


def test_generation_rejects_unknown_knowledge_bases_and_too_many_cases(tmp_path):
    client = generation_client(tmp_path, scripted_generation_model())
    with client:
        unknown = client.post("/datasets/generations", json={"knowledge_base_id": "missing"})
        too_many = client.post(
            "/datasets/generations",
            json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID, "case_count": 500},
        )
        evicted = client.get("/datasets/generations/not-a-generation")
    assert unknown.status_code == 404
    assert too_many.status_code == 422
    assert evicted.status_code == 404
    assert "no longer running" in evicted.json()["detail"]


def test_an_authentication_error_fails_the_generation_with_its_message(tmp_path):
    client = generation_client(tmp_path, FailingAuthenticationModel())
    with client:
        submitted = client.post(
            "/datasets/generations", json={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID}
        )
        generation = wait_for_generation(client, submitted.json()["status_url"])
    assert generation["status"] == "failed"
    assert "API key was rejected" in generation["error"]
    assert generation["dataset_id"] is None
