import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from openai.types import Batch
from openai.types.batch_request_counts import BatchRequestCounts

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchRejectedError,
)
from ragson_sdk.embedding_batches.schemas import EmbeddingBatchItem, EmbeddingBatchSubmission
from ragson_sdk.integrations.litellm.embedding_batch_client import LiteLLMEmbeddingBatchClient
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments

API_KEY = "sk-test-secret-key"
BATCH_PRICE_PER_TOKEN = 1e-08


def client(
    model: str = "openai/text-embedding-3-small", **connection: str
) -> LiteLLMEmbeddingBatchClient:
    return LiteLLMEmbeddingBatchClient(
        call_arguments=LiteLLMCallArguments(
            model=model,
            keyword_arguments={"api_key": API_KEY, "timeout": 5.0, **connection},
            secret_values=(API_KEY,),
        ),
        display_model_name="text-embedding-3-small",
        batch_provider="openai",
        texts_per_request=2,
        call_attempts=CallAttempts.fixed(1),
    )


def submission(count: int) -> EmbeddingBatchSubmission:
    return EmbeddingBatchSubmission(
        items=tuple(
            EmbeddingBatchItem(item_id=f"chunk-{position}", text=f"text {position}")
            for position in range(count)
        )
    )


def batch(status: str, *, completed: int = 0, output_file_id: str | None = None) -> Batch:
    return Batch(
        id="batch_1",
        completion_window="24h",
        created_at=0,
        endpoint="/v1/embeddings",
        input_file_id="file_in",
        object="batch",
        status=status,
        request_counts=BatchRequestCounts(completed=completed, failed=0, total=2),
        output_file_id=output_file_id,
    )


def output_line(custom_id: str, vectors: list[list[float]], *, status_code: int = 200) -> str:
    return json.dumps(
        {
            "custom_id": custom_id,
            "response": {
                "status_code": status_code,
                "body": {
                    "data": [
                        {"index": index, "embedding": vector}
                        for index, vector in reversed(list(enumerate(vectors)))
                    ],
                    "usage": {"prompt_tokens": 10},
                },
            },
        }
    )


async def byte_chunks(*chunks: bytes):
    for chunk in chunks:
        yield chunk


async def read_all(batch_client, batch_handle) -> tuple[dict[str, tuple[float, ...]], int]:
    pages = [page async for page in batch_client.outcome_pages(batch_handle)]
    vectors = {item_id: vector for page in pages for item_id, vector in page.vectors.items()}
    return vectors, sum(page.prompt_tokens for page in pages)


@pytest.fixture
def litellm_calls(monkeypatch):
    litellm = get_litellm()
    calls: dict[str, list[dict]] = {"create_file": [], "create_batch": []}

    async def create_file(**arguments):
        calls["create_file"].append(arguments)
        return SimpleNamespace(id="file_in")

    async def create_batch(**arguments):
        calls["create_batch"].append(arguments)
        return batch("validating")

    monkeypatch.setattr(litellm, "acreate_file", create_file)
    monkeypatch.setattr(litellm, "acreate_batch", create_batch)
    monkeypatch.setitem(
        litellm.model_cost,
        "text-embedding-3-small",
        {
            **litellm.model_cost.get("text-embedding-3-small", {}),
            "input_cost_per_token_batches": BATCH_PRICE_PER_TOKEN,
        },
    )
    return calls


async def test_submit_packs_texts_into_embedding_request_lines(litellm_calls):
    handle = await client().submit(submission(3))

    _, content = litellm_calls["create_file"][0]["file"]
    lines = [json.loads(line) for line in content.decode().splitlines()]
    assert lines == [
        {
            "custom_id": "0",
            "method": "POST",
            "url": "/v1/embeddings",
            "body": {"model": "text-embedding-3-small", "input": ["text 0", "text 1"]},
        },
        {
            "custom_id": "1",
            "method": "POST",
            "url": "/v1/embeddings",
            "body": {"model": "text-embedding-3-small", "input": ["text 2"]},
        },
    ]
    assert litellm_calls["create_batch"][0]["endpoint"] == "/v1/embeddings"
    assert litellm_calls["create_batch"][0]["input_file_id"] == "file_in"
    assert handle.batch_id == "batch_1"
    assert handle.provider_data == {"input_file_id": "file_in"}
    assert handle.items_per_request == 2


async def test_validating_and_finalizing_batches_are_in_progress(litellm_calls, monkeypatch):
    handle = await client().submit(submission(3))
    statuses = iter([batch("validating"), batch("finalizing", completed=1)])
    monkeypatch.setattr(get_litellm(), "aretrieve_batch", AsyncMock(side_effect=statuses))

    first, second = await client().poll(handle), await client().poll(handle)

    assert first.state == second.state == "in_progress"
    assert (second.done, second.total) == (2, 3)


async def test_a_partial_batch_returns_vectors_and_failed_items_together(
    litellm_calls, monkeypatch
):
    handle = await client().submit(submission(3))
    litellm = get_litellm()
    monkeypatch.setattr(
        litellm,
        "aretrieve_batch",
        AsyncMock(return_value=batch("completed", completed=1, output_file_id="file_out")),
    )
    output = "\n".join(
        [output_line("0", [[1.0, 0.0], [0.0, 1.0]]), output_line("1", [], status_code=500)]
    )
    monkeypatch.setattr(
        litellm, "afile_content", AsyncMock(return_value=SimpleNamespace(content=output.encode()))
    )

    vectors, prompt_tokens = await read_all(client(), handle)

    assert vectors == {"chunk-0": (1.0, 0.0), "chunk-1": (0.0, 1.0)}
    assert prompt_tokens == 10
    assert (await client().usage(handle, prompt_tokens)).cost_usd == pytest.approx(
        10 * BATCH_PRICE_PER_TOKEN
    )


async def test_a_model_without_a_batch_price_reports_no_cost(litellm_calls, monkeypatch):
    unpriced = client("openai/an-unpriced-embedding-model")
    handle = await unpriced.submit(submission(2))
    litellm = get_litellm()
    monkeypatch.setattr(
        litellm,
        "aretrieve_batch",
        AsyncMock(return_value=batch("completed", completed=1, output_file_id="file_out")),
    )
    monkeypatch.setattr(
        litellm,
        "afile_content",
        AsyncMock(return_value=SimpleNamespace(content=output_line("0", [[1.0], [0.5]]).encode())),
    )

    assert (await unpriced.usage(handle, 10)).cost_usd is None


async def test_a_refused_submit_is_a_rejection(monkeypatch):
    litellm = get_litellm()

    async def refuse(**arguments):
        raise litellm.BadRequestError(
            message="deployment is not a global batch deployment",
            model="text-embedding-3-small",
            llm_provider="azure",
        )

    monkeypatch.setattr(litellm, "acreate_file", refuse)

    with pytest.raises(EmbeddingBatchRejectedError):
        await client().submit(submission(1))


async def test_an_authentication_failure_propagates_as_authentication(monkeypatch):
    litellm = get_litellm()

    async def deny(**arguments):
        raise litellm.AuthenticationError(
            message=f"bad key {API_KEY}", model="text-embedding-3-small", llm_provider="openai"
        )

    monkeypatch.setattr(litellm, "acreate_file", deny)

    with pytest.raises(EmbeddingBatchAuthenticationError) as raised:
        await client().submit(submission(1))
    assert API_KEY not in str(raised.value)


async def test_a_free_batch_price_reports_a_zero_cost(litellm_calls, monkeypatch):
    handle = await client().submit(submission(2))
    litellm = get_litellm()
    monkeypatch.setitem(
        litellm.model_cost, "text-embedding-3-small", {"input_cost_per_token_batches": 0.0}
    )
    monkeypatch.setattr(
        litellm,
        "aretrieve_batch",
        AsyncMock(return_value=batch("completed", completed=1, output_file_id="file_out")),
    )
    monkeypatch.setattr(
        litellm,
        "afile_content",
        AsyncMock(return_value=SimpleNamespace(content=output_line("0", [[1.0], [0.5]]).encode())),
    )

    assert (await client().usage(handle, 10)).cost_usd == 0.0


async def test_a_streamed_output_file_is_read_line_by_line_across_chunks(
    litellm_calls, monkeypatch
):
    handle = await client().submit(submission(3))
    litellm = get_litellm()
    output = "\n".join([output_line("0", [[1.0, 0.0], [0.0, 1.0]]), output_line("1", [[0.5, 0.5]])])
    output_bytes = output.encode()
    split_inside_a_line = len(output_bytes) // 3
    monkeypatch.setattr(
        litellm,
        "aretrieve_batch",
        AsyncMock(return_value=batch("completed", completed=2, output_file_id="file_out")),
    )
    monkeypatch.setattr(
        litellm,
        "afile_content",
        AsyncMock(
            return_value=SimpleNamespace(
                stream_iterator=byte_chunks(
                    output_bytes[:split_inside_a_line], output_bytes[split_inside_a_line:]
                )
            )
        ),
    )

    vectors, prompt_tokens = await read_all(client(), handle)

    assert set(vectors) == {"chunk-0", "chunk-1", "chunk-2"}
    assert prompt_tokens == 20


class LostBatchResponses:
    """An OpenAI-compatible server that takes the file and drops the answer of each batch."""

    def __init__(self) -> None:
        self.batch_requests = 0

    async def answer(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        head = await reader.readuntil(b"\r\n\r\n")
        _, _, after_length_name = head.lower().partition(b"content-length: ")
        await reader.readexactly(int(after_length_name.partition(b"\r\n")[0]))
        if b"/batches" in head:
            self.batch_requests += 1
            writer.close()
            return
        stored_file = json.dumps(
            {
                "id": "file_in",
                "object": "file",
                "bytes": 1,
                "created_at": 0,
                "filename": "input.jsonl",
                "purpose": "batch",
                "status": "processed",
            }
        ).encode()
        writer.write(
            b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n"
            + f"Content-Length: {len(stored_file)}\r\n\r\n".encode()
            + stored_file
        )
        await writer.drain()
        writer.close()


async def test_a_lost_response_sends_the_paid_batch_once():
    provider = LostBatchResponses()
    server = await asyncio.start_server(provider.answer, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]

    async with server:
        with pytest.raises(EmbeddingBatchRejectedError):
            await client(api_base=f"http://127.0.0.1:{port}/v1").submit(submission(1))

    assert provider.batch_requests == 1
