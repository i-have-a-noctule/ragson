"""The paid embedding batches of OpenAI and OpenRouter, over real HTTP.

Catches:
- a second paid batch after a lost answer
- hidden retries of a vendor library around the file calls
- a rejected key that reads as a refused batch, so the build pays the synchronous API
- a temporary error that ends a paid batch
- a vector that lands on another text, or a missing vector that nobody embeds again
"""

import gc
from collections.abc import Iterator

import httpx
import pytest
from pydantic import JsonValue, SecretStr

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchRateLimitError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchSubmission,
)
from ragson_sdk.integrations.litellm.embedding_batch_client import LiteLLMEmbeddingBatchClient
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.integrations.openrouter.embedding_batch_client import (
    OpenRouterEmbeddingBatchClient,
)
from ragson_testkit.wiremock import Lane

API_KEY = "sk-batch-secret"
SUBMISSION = EmbeddingBatchSubmission(
    items=(
        EmbeddingBatchItem(item_id="refunds", text="the refund rule"),
        EmbeddingBatchItem(item_id="shipping", text="the shipping cost"),
        EmbeddingBatchItem(item_id="plants", text="the office plants"),
    )
)
SUBMITTED_BATCH = EmbeddingBatchHandle(
    batch_id="batch-1",
    client=EmbeddingBatchClientName.LITELLM,
    model="topic-embedding",
    item_ids=("refunds", "shipping", "plants"),
    items_per_request=2,
)
BATCH_ANSWER: dict[str, JsonValue] = {
    "id": "batch-1",
    "object": "batch",
    "endpoint": "/v1/embeddings",
    "input_file_id": "file-input",
    "completion_window": "24h",
    "created_at": 1767000000,
}


@pytest.fixture(autouse=True)
def no_garbage_collection_during_a_test() -> Iterator[None]:
    """LiteLLM drops one OpenAI client for each call. A collection closes the socket of that client
    and then its transport, which can cut a new connection that got the same file descriptor."""
    gc.disable()
    yield
    gc.collect()
    gc.enable()


def openai_batches(
    lane: Lane, *, scenario: str = "ok", attempts: int = 1
) -> LiteLLMEmbeddingBatchClient:
    return LiteLLMEmbeddingBatchClient(
        call_arguments=LiteLLMCallArguments(
            model="openai/topic-embedding",
            keyword_arguments={"api_key": API_KEY, "api_base": lane.base_url(scenario)},
            secret_values=(API_KEY,),
        ),
        display_model_name="topic-embedding",
        batch_provider="openai",
        texts_per_request=2,
        call_attempts=CallAttempts.fixed(attempts),
    )


def openrouter_batches(
    lane: Lane, http_client: httpx.AsyncClient, *, scenario: str = "ok", attempts: int = 1
) -> OpenRouterEmbeddingBatchClient:
    return OpenRouterEmbeddingBatchClient(
        http_client=http_client,
        api_key=SecretStr(API_KEY),
        model="topic-embedding",
        texts_per_request=2,
        timeout_seconds=30,
        call_attempts=CallAttempts.fixed(attempts),
        api_base=lane.base_url(scenario),
    )


def result_row(custom_id: str, *vectors: tuple[int, list[float]]) -> JsonValue:
    data: list[JsonValue] = [
        {"index": index, "embedding": list(vector)} for index, vector in vectors
    ]
    return {
        "custom_id": custom_id,
        "response": {"status_code": 200, "body": {"data": data, "usage": {"prompt_tokens": 3}}},
    }


async def vectors_from(client: EmbeddingBatchClient) -> dict[str, tuple[float, ...]]:
    return {
        item_id: vector
        async for page in client.outcome_pages(SUBMITTED_BATCH)
        for item_id, vector in page.vectors.items()
    }


async def openai_vectors(lane: Lane, *, attempts: int = 1) -> dict[str, tuple[float, ...]]:
    # LiteLLM downloads the file of a "completed" batch once more in the background, to log its
    # cost, and that request can take the one-time answer of a test.
    lane.answer_next(
        "batches/batch-1",
        {**BATCH_ANSWER, "status": "finalizing", "output_file_id": "file-output"},
    )
    return await vectors_from(openai_batches(lane, attempts=attempts))


async def test_a_file_upload_sends_one_request_for_each_attempt(lane: Lane):
    with pytest.raises(EmbeddingBatchRejectedError):
        await openai_batches(lane, scenario="server-error", attempts=2).submit(SUBMISSION)

    assert len(lane.requests_to("files")) == 2


async def test_a_poll_sends_one_request_for_each_attempt(lane: Lane):
    with pytest.raises(EmbeddingBatchUnavailableError):
        await openai_batches(lane, scenario="server-error", attempts=2).poll(SUBMITTED_BATCH)

    assert len(lane.requests_to("batches/batch-1")) == 2


async def test_a_result_download_sends_one_request_for_each_attempt(lane: Lane):
    lane.fail_once("files/file-output/content", status=500)
    lane.fail_once("files/file-output/content", status=500)

    with pytest.raises(EmbeddingBatchUnavailableError):
        await openai_vectors(lane, attempts=2)

    assert len(lane.requests_to("files/file-output/content")) == 2


async def test_a_lost_answer_never_submits_a_second_openai_batch(lane: Lane):
    lane.drop_next("batches")

    with pytest.raises(EmbeddingBatchRejectedError):
        await openai_batches(lane, attempts=3).submit(SUBMISSION)

    assert len(lane.requests_to("batches")) == 1


async def test_a_gateway_error_never_submits_a_second_openrouter_batch(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.fail_once("batches", status=502)

    with pytest.raises(EmbeddingBatchRejectedError):
        await openrouter_batches(lane, http_client, attempts=3).submit(SUBMISSION)

    assert len(lane.requests_to("batches")) == 1


async def test_a_rejected_key_stops_the_submit_and_stays_out_of_the_message(lane: Lane):
    with pytest.raises(EmbeddingBatchAuthenticationError) as raised:
        await openai_batches(lane, scenario="unauthorized").submit(SUBMISSION)

    assert API_KEY not in str(raised.value)


async def test_a_rejected_key_stops_the_poll(lane: Lane):
    with pytest.raises(EmbeddingBatchAuthenticationError):
        await openai_batches(lane, scenario="unauthorized").poll(SUBMITTED_BATCH)


async def test_openrouter_reports_a_rejected_key_and_hides_it(
    lane: Lane, http_client: httpx.AsyncClient
):
    with pytest.raises(EmbeddingBatchAuthenticationError) as raised:
        await openrouter_batches(lane, http_client, scenario="unauthorized").submit(SUBMISSION)

    assert API_KEY not in str(raised.value)


async def test_a_rate_limited_submit_says_so(lane: Lane):
    with pytest.raises(EmbeddingBatchRateLimitError):
        await openai_batches(lane, scenario="rate-limited").submit(SUBMISSION)


async def test_a_batch_that_the_provider_refused_gives_its_reason(lane: Lane):
    lane.answer_next(
        "batches/batch-1",
        {
            **BATCH_ANSWER,
            "status": "failed",
            "errors": {"object": "list", "data": [{"message": "Token limit reached"}]},
        },
    )

    status = await openai_batches(lane).poll(SUBMITTED_BATCH)

    assert (status.state, status.reason) == ("failed", "Token limit reached")


async def test_an_openrouter_batch_with_no_results_left_reads_as_expired(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.fail_once("batches/batch-1", status=410)

    status = await openrouter_batches(lane, http_client).poll(SUBMITTED_BATCH)

    assert (status.state, status.is_open) == ("expired", False)


async def test_a_temporary_error_does_not_end_an_openai_batch(lane: Lane):
    with pytest.raises(EmbeddingBatchUnavailableError):
        await openai_batches(lane, scenario="server-error").poll(SUBMITTED_BATCH)


async def test_a_temporary_error_does_not_end_an_openrouter_batch(
    lane: Lane, http_client: httpx.AsyncClient
):
    with pytest.raises(EmbeddingBatchUnavailableError):
        await openrouter_batches(lane, http_client, scenario="server-error").poll(SUBMITTED_BATCH)


async def test_a_partial_result_gives_each_vector_to_its_text_and_none_to_the_rest(lane: Lane):
    lane.answer_next("files/file-output/content", result_row("0", (1, [0, 1]), (0, [1, 0])))

    vectors = await openai_vectors(lane)

    assert vectors == {"refunds": (1.0, 0.0), "shipping": (0.0, 1.0)}


async def test_a_request_that_misses_one_vector_gives_none(lane: Lane):
    lane.answer_next("files/file-output/content", result_row("0", (1, [0, 1])))

    assert await openai_vectors(lane) == {}


async def test_the_second_page_of_openrouter_results_is_read(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next(
        "batches/batch-1/results",
        {
            "data": [result_row("0", (0, [1, 0]), (1, [0, 1]))],
            "has_more": True,
            "next_cursor": "page-2",
        },
    )
    lane.answer_next(
        "batches/batch-1/results", {"data": [result_row("1", (0, [0, 0]))], "has_more": False}
    )

    vectors = await vectors_from(openrouter_batches(lane, http_client))

    assert vectors == {"refunds": (1.0, 0.0), "shipping": (0.0, 1.0), "plants": (0.0, 0.0)}
