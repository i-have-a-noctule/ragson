"""Embedding calls over real HTTP.

Catches:
- vectors that return in another order and land on the wrong chunk
- hidden retries of a vendor library that send a paid call again
- a provider that asks for a wait and does not get it
- an incomplete answer that reaches the index as if it was complete
- an API key in the text of an error
- a compact vector that reaches the index with other numbers
- a server that gets a field that it can refuse
- a priced model that shows no cost because of its route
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


VECTOR = (0.5, -0.25, 0.125)
COMPACT_VECTOR = b64encode(array("f", VECTOR).tobytes()).decode()
COMPACT_ANSWER = {
    "object": "list",
    "model": "topic-embedding",
    "data": [{"object": "embedding", "index": 0, "embedding": COMPACT_VECTOR}],
    "usage": {"prompt_tokens": 3, "total_tokens": 3},
}


def provider_model(model: str, **arguments: JsonValue) -> LiteLLMEmbeddingModel:
    return LiteLLMEmbeddingModel(
        call_arguments=LiteLLMCallArguments(
            model=model,
            keyword_arguments={"api_key": API_KEY, **arguments},
            secret_values=(API_KEY,),
        ),
        display_model_name=model,
        batch_size=16,
        call_attempts=CallAttempts.fixed(1),
    )


@pytest.mark.parametrize(
    ("model", "field"),
    [
        ("azure_ai/embed-v-4-0", "encoding_format"),
        ("mistral/mistral-embed", "encoding_format"),
        ("openrouter/openai/text-embedding-3-small", "encoding_format"),
        ("voyage/voyage-3.5", "encoding_format"),
        ("jina_ai/jina-embeddings-v3", "embedding_type"),
    ],
)
async def test_a_provider_with_compact_vectors_sends_them_and_they_keep_their_numbers(
    lane: Lane, model: str, field: str
):
    lane.answer_next("embeddings", COMPACT_ANSWER)

    result = await provider_model(model, api_base=lane.base_url()).embed(REFUND)

    [request] = lane.requests_to("embeddings")
    assert result.vectors == (VECTOR,)
    assert json.loads(request.body)[field] == "base64"


async def test_azure_sends_compact_vectors_that_keep_their_numbers(lane: Lane):
    lane.answer_next("embeddings", COMPACT_ANSWER)
    model = provider_model(
        "azure/topic-embedding", api_base=lane.root_url(), api_version="2024-10-21"
    )

    result = await model.embed(REFUND)

    [request] = lane.requests_to("embeddings")
    assert result.vectors == (VECTOR,)
    assert json.loads(request.body)["encoding_format"] == "base64"


async def test_cohere_sends_compact_vectors_that_keep_their_numbers(lane: Lane):
    lane.answer_next(
        "embed",
        {
            "id": "1",
            "embeddings": {"base64": [COMPACT_VECTOR]},
            "texts": ["the refund rule"],
            "meta": {"billed_units": {"input_tokens": 3}},
        },
    )

    result = await provider_model("cohere/embed-v4.0", api_base=f"{lane.base_url()}/embed").embed(
        REFUND
    )

    [request] = lane.requests_to("embed")
    assert result.vectors == (VECTOR,)
    assert json.loads(request.body)["embedding_types"] == ["base64"]


@pytest.mark.parametrize(
    ("model", "sent_model", "cost_usd"),
    [
        # Three tokens at 0.008 USD for each million.
        ("together_ai/BAAI/bge-base-en-v1.5", "BAAI/bge-base-en-v1.5", 0.000000024),
        ("fireworks_ai/thenlper/gte-base", "thenlper/gte-base", 0.000000024),
    ],
)
async def test_a_provider_without_compact_vectors_gets_a_plain_request_and_keeps_its_price(
    lane: Lane, model: str, sent_model: str, cost_usd: float
):
    result = await provider_model(model, api_base=lane.base_url()).embed(REFUND)

    [request] = lane.requests_to("embeddings")
    assert json.loads(request.body) == {"model": sent_model, "input": ["the refund rule"]}
    assert result.usage.cost_usd == pytest.approx(cost_usd)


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
