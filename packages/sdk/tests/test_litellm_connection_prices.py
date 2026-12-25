from types import SimpleNamespace

import pytest

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.reranker import LiteLLMReranker
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.reranking.schemas import RerankRequest

UNMAPPED_MODEL = "anthropic/glm-5.3-flash"
CALL_ARGUMENTS = LiteLLMCallArguments(model=UNMAPPED_MODEL, keyword_arguments={}, secret_values=())
PRICE = ModelPrice(input_cost_per_token=1e-6, output_cost_per_token=4e-6)
UNPRICED_COST = {"response_cost": 0.0}
CHUNK = RetrievedChunk(
    chunk_id="concepts/a.md::0",
    knowledge_base_id="demo_kb",
    concept_path="concepts/a.md",
    ordinal=0,
    text="text",
    content_hash="a",
    score=0.5,
)


def respond_with(response: SimpleNamespace):
    async def respond(**_arguments: object) -> SimpleNamespace:
        return response

    return respond


CACHED_COUNTS = {"cached_tokens": 600, "cache_write_tokens": 0}


@pytest.mark.parametrize(
    "cache_usage",
    [CACHED_COUNTS, {"input_tokens_details": SimpleNamespace(**CACHED_COUNTS)}],
)
async def test_a_decision_model_uses_the_connection_price(
    monkeypatch: pytest.MonkeyPatch, cache_usage: dict[str, object]
):
    monkeypatch.setattr(
        get_litellm(),
        "asystemone",
        respond_with(
            SimpleNamespace(
                answers={"correct": SimpleNamespace(type="noul", noul=0.7)},
                usage=SimpleNamespace(input_tokens=1000, output_tokens=10, **cache_usage),
                hidden_params=UNPRICED_COST,
            )
        ),
    )
    decision_model = LiteLLMDecisionModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name=UNMAPPED_MODEL,
        call_attempts=CallAttempts.fixed(1),
        connection_price=PRICE.model_copy(update={"cache_read_cost_per_token": 1e-7}),
    )

    result = await decision_model.decide(
        DecisionRequest(
            context={"answer": "Paris"},
            questions=(
                DecisionQuestion(
                    question_id="correct",
                    instructions="Is it right?",
                    criteria={"yes": "It is right."},
                ),
            ),
        )
    )

    assert result.usage.cost_usd == pytest.approx(400 * 1e-6 + 600 * 1e-7 + 10 * 4e-6)


async def test_an_embedding_model_without_a_litellm_cost_uses_the_connection_price(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(
        get_litellm(),
        "aembedding",
        respond_with(
            SimpleNamespace(
                data=[{"index": 0, "embedding": [0.1, 0.2]}],
                usage=SimpleNamespace(prompt_tokens=500),
                _hidden_params=UNPRICED_COST,
            )
        ),
    )
    embedding_model = LiteLLMEmbeddingModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name=UNMAPPED_MODEL,
        batch_size=8,
        call_attempts=CallAttempts.fixed(1),
        connection_price=PRICE,
    )

    result = await embedding_model.embed(EmbeddingRequest(texts=("texto",), input_type="query"))

    assert result.usage.cost_usd == pytest.approx(500 * 1e-6)


@pytest.mark.parametrize(
    ("meta", "expected_cost"),
    [({"tokens": {"input_tokens": 300}}, 300 * 1e-6), (None, None)],
)
async def test_a_reranker_prices_the_tokens_the_provider_counted(
    monkeypatch: pytest.MonkeyPatch, meta: dict[str, object] | None, expected_cost: float | None
):
    monkeypatch.setattr(
        get_litellm(),
        "arerank",
        respond_with(
            SimpleNamespace(
                results=[{"index": 0, "relevance_score": 0.8}],
                meta=meta,
                _hidden_params=UNPRICED_COST,
            )
        ),
    )
    reranker = LiteLLMReranker(
        call_arguments=CALL_ARGUMENTS,
        display_model_name=UNMAPPED_MODEL,
        call_attempts=CallAttempts.fixed(1),
        connection_price=PRICE,
    )

    result = await reranker.rerank(RerankRequest(query="q", chunks=(CHUNK,), top_k=1))

    assert result.usage.cost_usd == (
        pytest.approx(expected_cost) if expected_cost is not None else None
    )
