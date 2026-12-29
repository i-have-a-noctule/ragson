"""Chat calls over real HTTP.

Catches:
- a provider that asks for a wait and does not get it
- a wrong request that is paid again
- an API key in the text of an error
- broken tool arguments that reach a tool as if they were complete
- a cost that ignores the typed price, or that reads as free when a rate is missing
"""

import pytest
from pydantic import JsonValue

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.language_models.errors import (
    LanguageModelAuthenticationError,
    LanguageModelRequestError,
    MalformedToolArgumentsError,
)
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall
from ragson_testkit.wiremock import Lane

API_KEY = "sk-chat-secret"
CHAT_ROUTE = "chat/completions"
ANSWER = "Refunds take five days [policies/refunds.md]."
QUESTION = CompletionRequest(
    messages=(
        ChatMessage.system("Answer from the passages."),
        ChatMessage.user("Refunds take five days. How long does a refund take?"),
    )
)


def language_model(
    lane: Lane,
    *,
    scenario: str = "ok",
    attempts: int = 1,
    timeout_seconds: float = 30,
    price: ModelPrice | None = None,
) -> LiteLLMLanguageModel:
    return LiteLLMLanguageModel(
        call_arguments=LiteLLMCallArguments(
            model="openai/careful",
            keyword_arguments={
                "api_key": API_KEY,
                "api_base": lane.base_url(scenario),
                "timeout": timeout_seconds,
            },
            secret_values=(API_KEY,),
        ),
        display_model_name="careful",
        call_attempts=CallAttempts.fixed(attempts),
        connection_price=price,
    )


def tool_call_with(arguments: str) -> JsonValue:
    call: JsonValue = {
        "id": "call-1",
        "type": "function",
        "function": {"name": "search", "arguments": arguments},
    }
    message: JsonValue = {"role": "assistant", "content": None, "tool_calls": [call]}
    return {
        "id": "chat-1",
        "object": "chat.completion",
        "created": 1767000000,
        "model": "careful",
        "choices": [{"index": 0, "finish_reason": "tool_calls", "message": message}],
    }


async def test_a_rate_limited_question_waits_as_asked_and_gets_its_answer(lane: Lane):
    lane.fail_once(CHAT_ROUTE, status=429, headers={"Retry-After": "0"})

    result = await language_model(lane, attempts=2).complete(QUESTION)

    first, second = lane.requests_to(CHAT_ROUTE)
    assert result.text == ANSWER
    assert second.logged_at - first.logged_at < 1000


async def test_a_question_recovers_from_one_server_error(lane: Lane):
    lane.fail_once(CHAT_ROUTE, status=500)

    result = await language_model(lane, attempts=2).complete(QUESTION)

    assert result.text == ANSWER


async def test_a_refused_question_is_sent_once(lane: Lane):
    lane.fail_once(CHAT_ROUTE, status=400)

    with pytest.raises(LanguageModelRequestError):
        await language_model(lane, attempts=2).complete(QUESTION)

    assert len(lane.requests_to(CHAT_ROUTE)) == 1


async def test_a_rejected_key_is_an_authentication_error_that_hides_the_key(lane: Lane):
    with pytest.raises(LanguageModelAuthenticationError) as raised:
        await language_model(lane, scenario="unauthorized", attempts=2).complete(QUESTION)

    assert API_KEY not in str(raised.value)
    assert len(lane.requests_to(CHAT_ROUTE)) == 1


async def test_a_provider_that_answers_too_late_is_a_request_error(lane: Lane):
    with pytest.raises(LanguageModelRequestError):
        await language_model(lane, scenario="slow", timeout_seconds=0.3).complete(QUESTION)


async def test_a_tool_call_arrives_with_its_arguments(lane: Lane):
    lane.answer_next(CHAT_ROUTE, tool_call_with('{"query": "refund"}'))

    result = await language_model(lane).complete(QUESTION)

    assert result.tool_calls == (
        ToolCall(call_id="call-1", name="search", arguments={"query": "refund"}),
    )


@pytest.mark.parametrize("arguments", ['{"query": "ref', '["refund"]'])
async def test_broken_tool_arguments_are_an_error_that_names_the_tool(lane: Lane, arguments: str):
    lane.answer_next(CHAT_ROUTE, tool_call_with(arguments))

    with pytest.raises(MalformedToolArgumentsError, match="search"):
        await language_model(lane).complete(QUESTION)


async def test_the_typed_price_sets_the_cost(lane: Lane):
    price = ModelPrice(input_cost_per_token=0.001, output_cost_per_token=0.002)

    result = await language_model(lane, price=price).complete(QUESTION)

    assert result.usage.cost_usd == pytest.approx(0.03)


async def test_a_missing_rate_leaves_the_cost_unknown(lane: Lane):
    price = ModelPrice(input_cost_per_token=0.001)

    result = await language_model(lane, price=price).complete(QUESTION)

    assert result.usage.cost_usd is None
