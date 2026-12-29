"""The rerankers that call a paid model, over real HTTP.

Catches:
- a rejected key that hides behind the first order, so a contender runs with no rerank
- a provider failure that ends an answer in place of the first order
- a score that lands on another passage, or is over 1
- a passage that the judge skipped and that disappears with no notice
"""

import json
from collections.abc import AsyncIterator, Callable

import httpx
import pytest
from pydantic import JsonValue, SecretStr

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.errors import ProviderAuthenticationError
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.reranker import LiteLLMReranker
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.integrations.openrouter.reranker import OpenRouterReranker
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.reranking.schemas import RerankRequest, RerankResult
from ragson_testkit.wiremock import Lane

API_KEY = "sk-rerank-secret"
ONE_ATTEMPT = CallAttempts.fixed(1)
RerankerOn = Callable[[str, httpx.AsyncClient], Reranker]


def passage(chunk_id: str, text: str, score: float) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="shop",
        concept_path=f"policies/{chunk_id}.md",
        ordinal=0,
        text=text,
        content_hash=chunk_id,
        score=score,
    )


REFUND_QUESTION = RerankRequest(
    query="How long does a refund take?",
    chunks=(
        passage("plants", "Water the office plants.", 0.8),
        passage("shipping", "The shipping cost is flat.", 0.7),
        passage("refunds", "A refund takes five days.", 0.6),
    ),
    top_k=2,
)


def call_arguments(model: str, base_url: str) -> LiteLLMCallArguments:
    return LiteLLMCallArguments(
        model=model,
        keyword_arguments={"api_key": API_KEY, "api_base": base_url},
        secret_values=(API_KEY,),
    )


def provider_reranker(base_url: str, _: httpx.AsyncClient) -> Reranker:
    return LiteLLMReranker(
        call_arguments=call_arguments("hosted_vllm/topic-rerank", base_url),
        display_model_name="topic-rerank",
        call_attempts=ONE_ATTEMPT,
    )


def openrouter_reranker(base_url: str, http_client: httpx.AsyncClient) -> Reranker:
    return OpenRouterReranker(
        http_client=http_client,
        api_key=SecretStr(API_KEY),
        model="topic-rerank",
        timeout_seconds=30,
        call_attempts=ONE_ATTEMPT,
        api_base=base_url,
    )


def decision_reranker(base_url: str, _: httpx.AsyncClient) -> Reranker:
    return DecisionReranker(
        decision_model=LiteLLMDecisionModel(
            call_arguments=call_arguments("hosted_vllm/topic-judge", base_url),
            display_model_name="topic-judge",
            call_attempts=ONE_ATTEMPT,
        )
    )


def evidence_judge(base_url: str, _: httpx.AsyncClient) -> Reranker:
    return EvidenceJudgeReranker(
        judge_language_model=LiteLLMLanguageModel(
            call_arguments=call_arguments("openai/careful", base_url),
            display_model_name="careful",
            call_attempts=ONE_ATTEMPT,
        )
    )


every_reranker = pytest.mark.parametrize(
    "reranker_on", [provider_reranker, openrouter_reranker, decision_reranker, evidence_judge]
)
every_rerank_api = pytest.mark.parametrize("reranker_on", [provider_reranker, openrouter_reranker])


def verdicts(**scores: float) -> JsonValue:
    entries = [
        {"id": chunk_id, "reason": "states the time", "score": score}
        for chunk_id, score in scores.items()
    ]
    return {
        "id": "chat-1",
        "object": "chat.completion",
        "created": 1767000000,
        "model": "careful",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": json.dumps(entries)},
            }
        ],
    }


def order_of(result: RerankResult) -> list[str]:
    return [chunk.chunk_id for chunk in result.chunks]


@pytest.fixture
async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


@every_rerank_api
async def test_the_passage_that_answers_the_question_moves_to_the_top(
    lane: Lane, http_client: httpx.AsyncClient, reranker_on: RerankerOn
):
    result = await reranker_on(lane.base_url(), http_client).rerank(REFUND_QUESTION)

    assert result.status == "reranked"
    assert order_of(result)[0] == "refunds"
    assert [chunk.score for chunk in result.chunks] == [0.9, 0.1]


async def test_a_decision_model_scores_each_passage_by_its_own_question(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next(
        "systemone",
        {
            "id": "decision-1",
            "model": "topic-judge",
            "answers": {
                "passage_3": {"type": "noul", "noul": 0.9},
                "passage_1": {"type": "noul", "noul": 0.1},
                "passage_2": {"type": "noul", "noul": 0.4},
            },
            "usage": {"input_tokens": 5, "output_tokens": 1},
        },
    )

    result = await decision_reranker(lane.base_url(), http_client).rerank(REFUND_QUESTION)

    assert order_of(result) == ["refunds", "shipping"]


async def test_the_evidence_judge_orders_by_its_scores_and_keeps_its_reason(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next("chat/completions", verdicts(plants=0, shipping=3, refunds=10))

    result = await evidence_judge(lane.base_url(), http_client).rerank(REFUND_QUESTION)

    best = result.chunks[0]
    assert (best.chunk_id, best.score) == ("refunds", 1.0)
    assert best.signals.evidence_verdict == "relevant"
    assert best.signals.evidence_reason == "states the time"


@every_reranker
async def test_a_rejected_key_stops_the_run(
    lane: Lane, http_client: httpx.AsyncClient, reranker_on: RerankerOn
):
    with pytest.raises(ProviderAuthenticationError) as raised:
        await reranker_on(lane.base_url("unauthorized"), http_client).rerank(REFUND_QUESTION)

    assert API_KEY not in str(raised.value)


@every_reranker
@pytest.mark.parametrize("scenario", ["server-error", "connection-reset"])
async def test_a_provider_failure_keeps_the_first_order_and_says_so(
    lane: Lane, http_client: httpx.AsyncClient, reranker_on: RerankerOn, scenario: str
):
    result = await reranker_on(lane.base_url(scenario), http_client).rerank(REFUND_QUESTION)

    assert result.status == "fallback"
    assert order_of(result) == ["plants", "shipping"]
    assert [chunk.signals.ranking_fallback for chunk in result.chunks] == [True, True]


async def test_a_rerank_score_over_one_keeps_the_first_order(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next(
        "rerank",
        {
            "id": "rerank-1",
            "results": [
                {"index": 0, "relevance_score": 0.1},
                {"index": 2, "relevance_score": 7.5},
            ],
        },
    )

    result = await provider_reranker(lane.base_url(), http_client).rerank(REFUND_QUESTION)

    assert result.status == "fallback"
    assert order_of(result) == ["plants", "shipping"]


async def test_a_judge_that_skips_a_passage_keeps_the_first_order_and_names_the_passage(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next("chat/completions", verdicts(plants=0, refunds=10))

    result = await evidence_judge(lane.base_url(), http_client).rerank(REFUND_QUESTION)

    assert order_of(result) == ["plants", "shipping"]
    assert "missing ['shipping']" in (result.error or "")
