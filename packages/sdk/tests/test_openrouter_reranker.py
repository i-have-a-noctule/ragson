from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.openrouter import reranker as reranker_module
from ragson_sdk.integrations.openrouter.reranker import OpenRouterReranker
from ragson_sdk.reranking.errors import RerankingAuthenticationError
from ragson_sdk.reranking.schemas import RerankRequest, RerankStatus

API_KEY = "sk-or-test-secret-key"
RERANK_URL = "https://openrouter.ai/api/v1/rerank"


def make_chunk(chunk_id: str) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo_kb",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text=f"text for {chunk_id}",
        content_hash=chunk_id,
        score=0.5,
    )


def reranker() -> OpenRouterReranker:
    return OpenRouterReranker(
        http_client=httpx.AsyncClient(),
        api_key=SecretStr(API_KEY),
        model="cohere/rerank-v3.5",
        timeout_seconds=5.0,
        call_attempts=CallAttempts.fixed(2),
    )


def respond(monkeypatch, *responses: httpx.Response) -> list[dict]:
    sent_payloads: list[dict] = []
    queued = list(responses)

    async def fake_post(_client, url, *, json, headers, timeout):
        assert url == RERANK_URL
        assert headers == {"Authorization": f"Bearer {API_KEY}"}
        sent_payloads.append(json)
        return queued.pop(0)

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    monkeypatch.setattr(reranker_module.asyncio, "sleep", AsyncMock())
    return sent_payloads


def response(status_code: int, body: dict | str) -> httpx.Response:
    request = httpx.Request("POST", RERANK_URL)
    if isinstance(body, str):
        return httpx.Response(status_code, text=body, request=request)
    return httpx.Response(status_code, json=body, request=request)


async def test_reranks_by_openrouter_relevance_and_reports_its_cost(monkeypatch):
    sent_payloads = respond(
        monkeypatch,
        response(
            200,
            {
                "results": [
                    {"index": 1, "relevance_score": 0.9, "document": {"text": "b"}},
                    {"index": 0, "relevance_score": 0.2, "document": {"text": "a"}},
                ],
                "usage": {"cost": 0.002, "search_units": 1},
            },
        ),
    )

    result = await reranker().rerank(
        RerankRequest(query="capital", chunks=(make_chunk("a"), make_chunk("b")), top_k=2)
    )

    assert result.status is RerankStatus.RERANKED
    assert [chunk.chunk_id for chunk in result.chunks] == ["b", "a"]
    assert result.usage.cost_usd == 0.002
    assert sent_payloads == [
        {
            "model": "cohere/rerank-v3.5",
            "query": "capital",
            "documents": ["text for a", "text for b"],
            "top_n": 2,
        }
    ]


async def test_retries_a_rate_limited_request(monkeypatch):
    sent_payloads = respond(
        monkeypatch,
        response(429, "slow down"),
        response(200, {"results": [{"index": 0, "relevance_score": 0.7, "document": {}}]}),
    )

    result = await reranker().rerank(RerankRequest(query="q", chunks=(make_chunk("a"),), top_k=1))

    assert result.status is RerankStatus.RERANKED
    assert len(sent_payloads) == 2


async def test_a_server_failure_falls_back_to_the_original_order(monkeypatch):
    respond(monkeypatch, response(500, "boom"), response(500, "boom"))

    result = await reranker().rerank(
        RerankRequest(query="q", chunks=(make_chunk("a"), make_chunk("b")), top_k=2)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["a", "b"]


async def test_a_rejected_key_propagates_without_leaking_it(monkeypatch):
    respond(monkeypatch, response(401, f"invalid key {API_KEY}"))

    with pytest.raises(RerankingAuthenticationError) as raised:
        await reranker().rerank(RerankRequest(query="q", chunks=(make_chunk("a"),), top_k=1))

    assert API_KEY not in str(raised.value)


async def test_a_rate_limited_request_waits_the_time_the_provider_asks_for(monkeypatch):
    sent_payloads = respond(
        monkeypatch,
        httpx.Response(
            429,
            text="slow down",
            headers={"Retry-After": "2"},
            request=httpx.Request("POST", RERANK_URL),
        ),
        response(200, {"results": [{"index": 0, "relevance_score": 0.7, "document": {}}]}),
    )
    waits: list[float] = []
    monkeypatch.setattr(reranker_module.asyncio, "sleep", AsyncMock(side_effect=waits.append))

    result = await reranker().rerank(RerankRequest(query="q", chunks=(make_chunk("a"),), top_k=1))

    assert result.status is RerankStatus.RERANKED
    assert len(sent_payloads) == 2
    assert waits == [2.0]
