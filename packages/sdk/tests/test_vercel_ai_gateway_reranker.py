from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.vercel_ai_gateway import reranker as reranker_module
from ragson_sdk.integrations.vercel_ai_gateway.reranker import VercelAIGatewayReranker, rerank_url
from ragson_sdk.reranking.errors import RerankingAuthenticationError
from ragson_sdk.reranking.schemas import RerankRequest, RerankStatus

API_KEY = "vck-test-secret-key"
RERANK_URL = "https://ai-gateway.vercel.sh/v2/rerank"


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


def reranker() -> VercelAIGatewayReranker:
    return VercelAIGatewayReranker(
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


@pytest.mark.parametrize(
    "api_base",
    [
        "https://ai-gateway.vercel.sh/v1",
        "https://ai-gateway.vercel.sh/v1/",
        "https://ai-gateway.vercel.sh",
    ],
)
def test_rerank_lives_at_the_host_root_whatever_the_api_base(api_base):
    assert rerank_url(api_base) == RERANK_URL


async def test_reranks_by_gateway_relevance_without_a_cost(monkeypatch):
    sent_payloads = respond(
        monkeypatch,
        response(
            200,
            {
                "id": "gen_1",
                "results": [
                    {"index": 1, "relevance_score": 0.9},
                    {"index": 0, "relevance_score": 0.2},
                    {"index": 7, "relevance_score": 0.99},
                ],
                "meta": {"billed_units": {"search_units": 1}},
            },
        ),
    )

    result = await reranker().rerank(
        RerankRequest(query="capital", chunks=(make_chunk("a"), make_chunk("b")), top_k=2)
    )

    assert result.status is RerankStatus.RERANKED
    assert [chunk.chunk_id for chunk in result.chunks] == ["b", "a"]
    assert result.usage.cost_usd is None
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
        response(200, {"results": [{"index": 0, "relevance_score": 0.7}]}),
    )

    result = await reranker().rerank(RerankRequest(query="q", chunks=(make_chunk("a"),), top_k=1))

    assert result.status is RerankStatus.RERANKED
    assert len(sent_payloads) == 2


async def test_an_exhausted_budget_falls_back_without_retrying(monkeypatch):
    sent_payloads = respond(monkeypatch, response(402, "insufficient credits"))

    result = await reranker().rerank(
        RerankRequest(query="q", chunks=(make_chunk("a"), make_chunk("b")), top_k=2)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["a", "b"]
    assert len(sent_payloads) == 1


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
        response(200, {"results": [{"index": 0, "relevance_score": 0.7}]}),
    )
    waits: list[float] = []
    monkeypatch.setattr(reranker_module.asyncio, "sleep", AsyncMock(side_effect=waits.append))

    result = await reranker().rerank(RerankRequest(query="q", chunks=(make_chunk("a"),), top_k=1))

    assert result.status is RerankStatus.RERANKED
    assert len(sent_payloads) == 2
    assert waits == [2.0]
