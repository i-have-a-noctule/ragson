from types import SimpleNamespace

import httpx
import pytest
from openai import APIError

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embeddings.errors import EmbeddingCountMismatchError, EmbeddingRequestError
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.evaluation.errors import AnswerJudgeError
from ragson_sdk.evaluation.evaluators.decision_answer_judge import DecisionAnswerJudge
from ragson_sdk.evaluation.schemas import AnswerJudgmentRequest
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel, to_tool_call
from ragson_sdk.integrations.litellm.reranker import LiteLLMReranker
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.language_models.errors import (
    LanguageModelRateLimitError,
    LanguageModelRequestError,
    MalformedToolArgumentsError,
)
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolSpec
from ragson_sdk.reranking.schemas import RerankRequest, RerankStatus
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.errors import MissingApiKeyError
from ragson_server.infrastructure.connections.schemas import ConnectionSource

SECRET_API_KEY = "sk-test-secret"
CALL_ARGUMENTS = LiteLLMCallArguments(
    model="openrouter/test-model",
    keyword_arguments={"api_key": SECRET_API_KEY},
    secret_values=(SECRET_API_KEY,),
)


def make_api_error() -> APIError:
    return APIError(
        f"upstream unavailable for key {SECRET_API_KEY}",
        request=httpx.Request("POST", "https://openrouter.test/v1"),
        body=None,
    )


async def test_vendor_errors_are_wrapped_and_secrets_redacted(mocker):
    mocker.patch("litellm.acompletion", side_effect=make_api_error())
    language_model = LiteLLMLanguageModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(1),
    )

    with pytest.raises(LanguageModelRequestError, match="chat request failed") as raised:
        await language_model.complete(CompletionRequest(messages=(ChatMessage.user("hola"),)))
    assert SECRET_API_KEY not in str(raised.value)

    mocker.patch("litellm.aembedding", side_effect=make_api_error())
    embedding_model = LiteLLMEmbeddingModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        batch_size=8,
        call_attempts=CallAttempts.fixed(1),
    )

    with pytest.raises(EmbeddingRequestError, match="embedding request failed"):
        await embedding_model.embed(EmbeddingRequest(texts=("texto",), input_type="document"))


def completion_response() -> SimpleNamespace:
    return SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(content="hola", tool_calls=None), finish_reason="stop"
            )
        ],
        usage=None,
    )


async def test_tool_choice_is_forwarded_only_with_tools(mocker):
    completion = mocker.patch("litellm.acompletion", return_value=completion_response())
    language_model = LiteLLMLanguageModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(1),
    )
    search_tool = ToolSpec(name="search", description="Search", parameters_schema={})

    await language_model.complete(
        CompletionRequest(
            messages=(ChatMessage.user("hola"),), tools=(search_tool,), tool_choice="required"
        )
    )
    await language_model.complete(
        CompletionRequest(messages=(ChatMessage.user("hola"),), tool_choice="required")
    )

    with_tools, without_tools = (call.kwargs for call in completion.call_args_list)
    assert with_tools["tool_choice"] == "required"
    assert "tool_choice" not in without_tools


def test_malformed_tool_arguments_raise_sdk_error():
    sdk_tool_call = SimpleNamespace(
        id="call-1", function=SimpleNamespace(name="search", arguments="{not json")
    )

    with pytest.raises(MalformedToolArgumentsError, match="search"):
        to_tool_call(sdk_tool_call)


async def test_embeddings_rejects_partial_vector_count(mocker):
    mocker.patch(
        "litellm.aembedding",
        return_value=SimpleNamespace(data=[{"index": 0, "embedding": [0.1, 0.2]}]),
    )
    embedding_model = LiteLLMEmbeddingModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        batch_size=8,
        call_attempts=CallAttempts.fixed(1),
    )

    with pytest.raises(EmbeddingCountMismatchError, match="1 vectors"):
        await embedding_model.embed(
            EmbeddingRequest(texts=("texto uno", "texto dos"), input_type="document")
        )


def test_missing_api_key_is_rejected_before_any_call():
    credentials = ProviderCredentials(
        connection=ProviderConnection(
            connection_id="user:openrouter",
            display_name="OpenRouter",
            source=ConnectionSource.USER,
            provider_type=ProviderType.OPENROUTER,
            enabled_capabilities=frozenset({ProviderCapability.LLM}),
        )
    )

    with pytest.raises(MissingApiKeyError):
        build_litellm_arguments(
            credentials, ProviderCapability.LLM, "test-model", timeout_seconds=10.0
        )


def make_rate_limit_error(retry_after: str) -> Exception:
    return get_litellm().RateLimitError(
        f"slow down {SECRET_API_KEY}",
        llm_provider="openrouter",
        model="test-model",
        response=httpx.Response(
            429,
            headers={"Retry-After": retry_after},
            request=httpx.Request("POST", "https://openrouter.test/v1"),
        ),
    )


async def test_a_retry_waits_the_time_the_provider_asks_for(mocker):
    sleep = mocker.patch("ragson_sdk.integrations.litellm.retries.asyncio.sleep")
    mocker.patch(
        "litellm.acompletion",
        side_effect=[make_rate_limit_error("3"), completion_response()],
    )
    language_model = LiteLLMLanguageModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(2),
    )

    await language_model.complete(CompletionRequest(messages=(ChatMessage.user("hola"),)))

    sleep.assert_called_once_with(3.0)


async def test_the_last_rate_limit_response_raises_a_rate_limit_error(mocker):
    mocker.patch("litellm.acompletion", side_effect=make_rate_limit_error("1"))
    language_model = LiteLLMLanguageModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(1),
    )

    with pytest.raises(LanguageModelRateLimitError, match="rate limit") as raised:
        await language_model.complete(CompletionRequest(messages=(ChatMessage.user("hola"),)))
    assert isinstance(raised.value, LanguageModelRequestError)
    assert SECRET_API_KEY not in str(raised.value)


async def test_an_out_of_range_decision_probability_fails_the_judgment_not_the_case(mocker):
    mocker.patch(
        "litellm.asystemone",
        return_value=SimpleNamespace(
            answers={
                "context_faithfulness": SimpleNamespace(type="noul", noul=1.4),
                "question_relevance": SimpleNamespace(type="noul", noul=0.9),
            },
            usage=None,
            hidden_params={},
        ),
    )
    judge = DecisionAnswerJudge(
        decision_model=LiteLLMDecisionModel(
            call_arguments=CALL_ARGUMENTS,
            display_model_name="test-model",
            call_attempts=CallAttempts.fixed(1),
        )
    )

    with pytest.raises(AnswerJudgeError, match="invalid probability"):
        await judge.judge(AnswerJudgmentRequest(question="Q?", answer="A", context_texts=("C",)))


async def test_a_completion_counts_one_model_call(mocker):
    mocker.patch("litellm.acompletion", return_value=completion_response())
    language_model = LiteLLMLanguageModel(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(1),
    )

    completion = await language_model.complete(
        CompletionRequest(messages=(ChatMessage.user("hola"),))
    )

    assert completion.usage.calls == 1


async def test_an_unreadable_paid_rerank_keeps_its_cost_in_the_fallback(mocker):
    mocker.patch(
        "litellm.arerank",
        return_value=SimpleNamespace(
            results=[{"unexpected": "shape"}], _hidden_params={"response_cost": 0.002}
        ),
    )
    reranker = LiteLLMReranker(
        call_arguments=CALL_ARGUMENTS,
        display_model_name="test-model",
        call_attempts=CallAttempts.fixed(1),
    )
    passage = RetrievedChunk(
        chunk_id="pto::0",
        knowledge_base_id="demo",
        concept_path="policies/pto.md",
        ordinal=0,
        text="Employees get 26 days.",
        content_hash="pto",
        score=0.5,
    )

    result = await reranker.rerank(RerankRequest(query="days", chunks=(passage,), top_k=1))

    assert result.status == RerankStatus.FALLBACK
    assert result.usage == ModelUsage(cost_usd=0.002, calls=1)
