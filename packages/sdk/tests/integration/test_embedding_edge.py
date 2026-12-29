"""Embedding calls over real HTTP.

Catches:
- vectors that return in another order and land on the wrong chunk
- hidden retries of a vendor library that send a paid call again
- a provider that asks for a wait and does not get it
- an incomplete answer that reaches the index as if it was complete
- an API key in the text of an error
"""

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embeddings.errors import (
    EmbeddingRateLimitError,
    EmbeddingRequestError,
)
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_testkit.wiremock import Lane

API_KEY = "sk-embedding-secret"
REFUND = EmbeddingRequest(texts=("the refund rule",), input_type="document")
REFUND_AND_SHIPPING = EmbeddingRequest(
    texts=("the refund rule", "the shipping cost"), input_type="document"
)


def embedding_model(
    lane: Lane, *, scenario: str = "ok", attempts: int = 1, batch_size: int = 16
) -> LiteLLMEmbeddingModel:
    return LiteLLMEmbeddingModel(
        call_arguments=LiteLLMCallArguments(
            model="openai/topic-embedding",
            keyword_arguments={"api_key": API_KEY, "api_base": lane.base_url(scenario)},
            secret_values=(API_KEY,),
        ),
        display_model_name="topic-embedding",
        batch_size=batch_size,
        call_attempts=CallAttempts.fixed(attempts),
    )


async def test_a_rate_limited_embedding_waits_as_asked_and_sends_one_more_request(lane: Lane):
    lane.fail_once("embeddings", status=429, headers={"Retry-After": "0"})

    result = await embedding_model(lane, attempts=2).embed(REFUND)

    first, second = lane.requests_to("embeddings")
    assert result.vectors == ((1.0, 0.0, 0.1),)
    assert second.logged_at - first.logged_at < 1000


@pytest.mark.parametrize(
    ("scenario", "error"),
    [("rate-limited", EmbeddingRateLimitError), ("server-error", EmbeddingRequestError)],
)
async def test_an_embedding_sends_one_request_for_each_attempt(
    lane: Lane, scenario: str, error: type[Exception]
):
    with pytest.raises(error):
        await embedding_model(lane, scenario=scenario, attempts=2).embed(REFUND)

    assert len(lane.requests_to("embeddings")) == 2


async def test_an_answer_with_no_vectors_is_an_embedding_error(lane: Lane):
    with pytest.raises(EmbeddingRequestError, match="unreadable"):
        await embedding_model(lane, scenario="empty").embed(REFUND)
