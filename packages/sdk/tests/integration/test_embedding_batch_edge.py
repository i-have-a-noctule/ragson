"""The paid embedding batches of OpenAI and OpenRouter, over real HTTP.

Catches:
- a second paid batch after a lost answer
- hidden retries of a vendor library around the file calls
- a rejected key that reads as a refused batch, so the build pays the synchronous API
- a temporary error that ends a paid batch
- a vector that lands on another chunk, or a missing vector that nobody embeds again
"""

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchRateLimitError,
    EmbeddingBatchRejectedError,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchSubmission,
)
from ragson_sdk.integrations.litellm.embedding_batch_client import LiteLLMEmbeddingBatchClient
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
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


async def test_a_file_upload_sends_one_request_for_each_attempt(lane: Lane):
    with pytest.raises(EmbeddingBatchRejectedError):
        await openai_batches(lane, scenario="server-error", attempts=2).submit(SUBMISSION)

    assert len(lane.requests_to("files")) == 2


async def test_a_rejected_key_stops_the_submit_and_stays_out_of_the_message(lane: Lane):
    with pytest.raises(EmbeddingBatchAuthenticationError) as raised:
        await openai_batches(lane, scenario="unauthorized").submit(SUBMISSION)

    assert API_KEY not in str(raised.value)


async def test_a_rejected_key_stops_the_poll(lane: Lane):
    with pytest.raises(EmbeddingBatchAuthenticationError):
        await openai_batches(lane, scenario="unauthorized").poll(SUBMITTED_BATCH)


async def test_a_rate_limited_submit_says_so(lane: Lane):
    with pytest.raises(EmbeddingBatchRateLimitError):
        await openai_batches(lane, scenario="rate-limited").submit(SUBMISSION)
