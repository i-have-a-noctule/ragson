import json
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchSubmission,
)
from ragson_sdk.integrations.openrouter import embedding_batch_client as client_module
from ragson_sdk.integrations.openrouter.embedding_batch_client import (
    RESULTS_PAGE_SIZE,
    OpenRouterEmbeddingBatchClient,
)

API_KEY = "sk-or-test-secret-key"
BATCHES_URL = "https://openrouter.ai/api/v1/batches"
MODEL = "openai/text-embedding-3-small"


def client() -> OpenRouterEmbeddingBatchClient:
    return OpenRouterEmbeddingBatchClient(
        http_client=httpx.AsyncClient(),
        api_key=SecretStr(API_KEY),
        model=MODEL,
        texts_per_request=2,
        timeout_seconds=5.0,
        call_attempts=CallAttempts.fixed(2),
    )


def handle(item_count: int = 3) -> EmbeddingBatchHandle:
    return EmbeddingBatchHandle(
        batch_id="batch_1",
        client=OpenRouterEmbeddingBatchClient.name,
        model=MODEL,
        item_ids=tuple(f"chunk-{position}" for position in range(item_count)),
        items_per_request=2,
    )


def respond(monkeypatch, routes: dict[tuple[str, str], list[httpx.Response]]) -> list[dict]:
    sent: list[dict] = []

    async def fake_request(_client, method, url, *, content, params, headers, timeout):
        assert headers["Authorization"] == f"Bearer {API_KEY}"
        sent.append(
            {
                "method": method,
                "url": url,
                "json": json.loads(content) if content else None,
                "params": params,
            }
        )
        return routes[(method, url)].pop(0)

    monkeypatch.setattr(httpx.AsyncClient, "request", fake_request)
    monkeypatch.setattr(client_module.asyncio, "sleep", AsyncMock())
    return sent


def response(status_code: int, body: dict | str) -> httpx.Response:
    request = httpx.Request("GET", BATCHES_URL)
    if isinstance(body, str):
        return httpx.Response(status_code, text=body, request=request)
    return httpx.Response(status_code, json=body, request=request)


def result_row(custom_id: str, vectors: list[list[float]]) -> dict:
    return {
        "id": f"batch_req_{custom_id}",
        "custom_id": custom_id,
        "response": {
            "status_code": 200,
            "body": {
                "data": [
                    {"index": index, "embedding": vector} for index, vector in enumerate(vectors)
                ],
                "usage": {"prompt_tokens": 7},
            },
        },
        "error": None,
    }


async def read_all(batch_client, batch_handle) -> tuple[dict[str, tuple[float, ...]], int]:
    pages = [page async for page in batch_client.outcome_pages(batch_handle)]
    vectors = {item_id: vector for page in pages for item_id, vector in page.vectors.items()}
    return vectors, sum(page.prompt_tokens for page in pages)


async def test_submit_puts_the_requests_last_and_sends_no_input_type(monkeypatch):
    sent = respond(
        monkeypatch,
        {("POST", BATCHES_URL): [response(202, {"id": "batch_1", "status": "validating"})]},
    )
    submission = EmbeddingBatchSubmission(
        items=tuple(
            EmbeddingBatchItem(item_id=f"chunk-{position}", text=f"text {position}")
            for position in range(3)
        )
    )

    submitted = await client().submit(submission)

    payload = sent[0]["json"]
    assert list(payload) == ["endpoint", "model", "completion_window", "requests"]
    assert payload["requests"] == [
        {"custom_id": "0", "body": {"model": MODEL, "input": ["text 0", "text 1"]}},
        {"custom_id": "1", "body": {"model": MODEL, "input": ["text 2"]}},
    ]
    assert submitted == handle()


async def test_a_model_without_a_batch_variant_is_rejected(monkeypatch):
    respond(monkeypatch, {("POST", BATCHES_URL): [response(400, "model has no batch variant")]})

    with pytest.raises(EmbeddingBatchRejectedError):
        await client().submit(
            EmbeddingBatchSubmission(items=(EmbeddingBatchItem(item_id="chunk-0", text="text"),))
        )


async def test_a_rejected_key_is_an_authentication_error_without_the_key(monkeypatch):
    respond(monkeypatch, {("POST", BATCHES_URL): [response(401, f"bad key {API_KEY}")]})

    with pytest.raises(EmbeddingBatchAuthenticationError) as raised:
        await client().submit(
            EmbeddingBatchSubmission(items=(EmbeddingBatchItem(item_id="chunk-0", text="text"),))
        )
    assert API_KEY not in str(raised.value)


async def test_poll_maps_the_openrouter_states_and_counts(monkeypatch):
    batch_url = f"{BATCHES_URL}/batch_1"
    respond(
        monkeypatch,
        {
            ("GET", batch_url): [
                response(
                    200,
                    {
                        "id": "batch_1",
                        "status": "finalizing",
                        "request_counts": {"completed": 1, "total": 2},
                    },
                ),
                response(410, "expired"),
            ]
        },
    )

    finalizing, gone = await client().poll(handle()), await client().poll(handle())

    assert (finalizing.state, finalizing.done, finalizing.total) == ("in_progress", 2, 3)
    assert gone.state == "expired"


async def test_outcome_pages_the_results_and_matches_rows_by_custom_id(monkeypatch):
    batch_url = f"{BATCHES_URL}/batch_1"
    results_url = f"{batch_url}/results"
    sent = respond(
        monkeypatch,
        {
            ("GET", batch_url): [
                response(200, {"id": "batch_1", "status": "completed", "usage": {"cost": 0.25}})
            ],
            ("GET", results_url): [
                response(
                    200,
                    {
                        "data": [result_row("1", [[0.5, 0.5]])],
                        "has_more": True,
                        "next_cursor": "page-2",
                    },
                ),
                response(
                    200,
                    {
                        "data": [
                            result_row("0", [[1.0, 0.0], [0.0, 1.0]]),
                            {"custom_id": "9", "response": None, "error": {"message": "bad"}},
                        ],
                        "has_more": False,
                        "next_cursor": None,
                    },
                ),
            ],
        },
    )

    vectors, prompt_tokens = await read_all(client(), handle())

    assert vectors == {
        "chunk-0": (1.0, 0.0),
        "chunk-1": (0.0, 1.0),
        "chunk-2": (0.5, 0.5),
    }
    assert prompt_tokens == 14
    assert (await client().usage(handle(), prompt_tokens)).cost_usd == 0.25
    assert sent[1]["params"] == {"limit": RESULTS_PAGE_SIZE, "cursor": "page-2"}


async def test_an_errored_row_leaves_its_items_failed(monkeypatch):
    batch_url = f"{BATCHES_URL}/batch_1"
    respond(
        monkeypatch,
        {
            ("GET", batch_url): [response(200, {"id": "batch_1", "status": "completed"})],
            ("GET", f"{batch_url}/results"): [
                response(
                    200,
                    {
                        "data": [
                            result_row("1", [[0.5, 0.5]]),
                            {"custom_id": "0", "response": None, "error": {"message": "bad"}},
                        ],
                        "has_more": False,
                    },
                )
            ],
        },
    )

    vectors, _ = await read_all(client(), handle())

    assert set(vectors) == {"chunk-2"}
    assert (await client().usage(handle(), 0)).cost_usd is None


async def test_a_poll_that_keeps_hitting_the_rate_limit_is_unavailable_not_failed(monkeypatch):
    batch_url = f"{BATCHES_URL}/batch_1"
    respond(
        monkeypatch,
        {("GET", batch_url): [response(429, "slow down"), response(429, "slow down")]},
    )

    with pytest.raises(EmbeddingBatchUnavailableError):
        await client().poll(handle())


async def test_a_submit_that_gets_a_server_error_is_not_retried(monkeypatch):
    sent = respond(
        monkeypatch,
        {("POST", BATCHES_URL): [response(502, "bad gateway"), response(202, {"id": "dup"})]},
    )

    with pytest.raises(EmbeddingBatchRejectedError):
        await client().submit(
            EmbeddingBatchSubmission(items=(EmbeddingBatchItem(item_id="chunk-0", text="text"),))
        )
    assert len(sent) == 1
