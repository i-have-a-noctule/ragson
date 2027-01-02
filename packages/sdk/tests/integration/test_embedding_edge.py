"""Embedding calls over real HTTP.

Catches:
- vectors that return in another order and land on the wrong chunk
- hidden retries of a vendor library that send a paid call again
- a provider that asks for a wait and does not get it
- an incomplete answer that reaches the index as if it was complete
- an API key in the text of an error
- a compact vector that reaches the index with other numbers
- a custom server that gets a field that it can refuse
- a custom server that offers a priced model and shows no cost
"""

import json
from array import array
from base64 import b64encode

import pytest
from pydantic import JsonValue

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.embeddings.errors import (
    EmbeddingAuthenticationError,
    EmbeddingCountMismatchError,
    EmbeddingDimensionsMismatchError,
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
    lane: Lane,
    *,
    scenario: str = "ok",
    attempts: int = 1,
    batch_size: int = 16,
    model: str = "topic-embedding",
) -> LiteLLMEmbeddingModel:
    return LiteLLMEmbeddingModel(
        call_arguments=LiteLLMCallArguments(
            model=f"openai/{model}",
            keyword_arguments={"api_key": API_KEY, "api_base": lane.base_url(scenario)},
            secret_values=(API_KEY,),
        ),
        display_model_name=model,
        batch_size=batch_size,
        call_attempts=CallAttempts.fixed(attempts),
    )


def answer_with(*vectors: tuple[int, list[float]]) -> JsonValue:
    data: list[JsonValue] = [
        {"object": "embedding", "index": index, "embedding": list(vector)}
        for index, vector in vectors
    ]
    return {"object": "list", "model": "topic-embedding", "data": data}


async def test_azure_sends_compact_vectors_that_keep_their_numbers(lane: Lane):
    vector = (0.5, -0.25, 0.125)
    compact = b64encode(array("f", vector).tobytes()).decode()
    lane.answer_next(
        "embeddings",
        {
            "object": "list",
            "model": "topic-embedding",
            "data": [{"object": "embedding", "index": 0, "embedding": compact}],
        },
    )
    model = LiteLLMEmbeddingModel(
        call_arguments=LiteLLMCallArguments(
            model="azure/topic-embedding",
            keyword_arguments={
                "api_key": API_KEY,
                "api_base": lane.root_url(),
                "api_version": "2024-10-21",
            },
            secret_values=(API_KEY,),
        ),
        display_model_name="topic-embedding",
        batch_size=16,
        call_attempts=CallAttempts.fixed(1),
    )

    result = await model.embed(REFUND)

    [request] = lane.requests_to("embeddings")
    assert result.vectors == (vector,)
    assert json.loads(request.body)["encoding_format"] == "base64"


async def test_a_custom_server_gets_only_the_model_and_the_texts(lane: Lane):
    await embedding_model(lane).embed(REFUND)

    [request] = lane.requests_to("embeddings")
    assert json.loads(request.body) == {"model": "topic-embedding", "input": ["the refund rule"]}


async def test_a_custom_server_with_an_openai_model_keeps_the_listed_price(lane: Lane):
    result = await embedding_model(lane, model="text-embedding-3-small").embed(REFUND)

    # Three tokens at 0.02 USD for each million.
    assert result.usage.cost_usd == pytest.approx(0.00000006)


async def test_each_text_gets_its_own_vector_when_the_answer_has_another_order(lane: Lane):
    lane.answer_next("embeddings", answer_with((1, [0, 1]), (0, [1, 0])))

    result = await embedding_model(lane).embed(REFUND_AND_SHIPPING)

    assert result.vectors == ((1.0, 0.0), (0.0, 1.0))


async def test_texts_over_the_batch_size_keep_their_order_and_add_up_their_tokens(lane: Lane):
    result = await embedding_model(lane, batch_size=1).embed(REFUND_AND_SHIPPING)

    assert result.vectors == ((1.0, 0.0, 0.1), (0.0, 1.0, 0.1))
    assert (result.usage.calls, result.usage.prompt_tokens) == (2, 6)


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


async def test_a_rejected_key_is_an_authentication_error_that_hides_the_key(lane: Lane):
    with pytest.raises(EmbeddingAuthenticationError) as raised:
        await embedding_model(lane, scenario="unauthorized", attempts=2).embed(REFUND)

    assert API_KEY not in str(raised.value)
    assert len(lane.requests_to("embeddings")) == 1


async def test_an_answer_with_no_vectors_is_an_embedding_error_and_is_not_paid_twice(lane: Lane):
    with pytest.raises(EmbeddingRequestError, match="unreadable"):
        await embedding_model(lane, scenario="empty", attempts=2).embed(REFUND)

    assert len(lane.requests_to("embeddings")) == 1


@pytest.mark.parametrize(
    ("answer", "error"),
    [
        pytest.param(answer_with((0, [1, 0])), EmbeddingCountMismatchError, id="one too few"),
        pytest.param(
            answer_with((0, [1, 0]), (1, [0, 1, 0])),
            EmbeddingDimensionsMismatchError,
            id="two sizes",
        ),
    ],
)
async def test_an_incomplete_answer_is_refused(
    lane: Lane, answer: JsonValue, error: type[Exception]
):
    lane.answer_next("embeddings", answer)

    with pytest.raises(error):
        await embedding_model(lane).embed(REFUND_AND_SHIPPING)
