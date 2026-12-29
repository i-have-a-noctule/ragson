"""The paid embedding batches of OpenAI and OpenRouter, over real HTTP.

Catches:
- hidden retries of a vendor library around the file calls
"""

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchRejectedError,
)
from ragson_sdk.embedding_batches.schemas import (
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
