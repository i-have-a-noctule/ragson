"""Prompts that a ChatGPT subscription pays for, over real HTTP.

Catches:
- a refused account that fails call by call, so its contender loses a comparison it did not run
- a plan that is used twice for one answer, because a call repeats after the stream opened
- a cut or broken stream that reads as a whole answer
- a plan limit that reads as a short rate limit, so a job goes on and fails call by call
- a plan limit that hides behind the first order of the evidence judge
- a session token in the text of an error
- an expired token that ends the work in place of one renewal, or that renews without end
- a request with a field that the plan refuses
- a plan cost that reads as money that the user paid
- a model that OpenAI hides, offered as a choice
"""

import json
from collections.abc import AsyncIterator, Sequence

import httpx
import pytest
from pydantic import JsonValue, SecretStr

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.errors import ProviderAccountPausedError
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.chatgpt_plan.language_model import ChatGPTPlanLanguageModel
from ragson_sdk.integrations.chatgpt_plan.model_listing import fetch_chatgpt_plan_models
from ragson_sdk.language_models.errors import (
    LanguageModelAccountRefusedError,
    LanguageModelPlanLimitError,
    LanguageModelRequestError,
    MalformedToolArgumentsError,
)
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    ImagePart,
    ToolCall,
    ToolSpec,
)
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.reranking.schemas import RerankRequest
from ragson_testkit.wiremock import Lane

FIRST_TOKEN = "first-plan-token"
RENEWED_TOKEN = "renewed-plan-token"
ROUTE = "responses"
LIMIT_CODE = "subscription_sharing_usage_limit_exceeded"
API_PRICE = ModelPrice(
    input_cost_per_token=0.001, output_cost_per_token=0.002, cache_read_cost_per_token=0.0001
)
QUESTION = CompletionRequest(
    messages=(
        ChatMessage.system("Answer from the passages."),
        ChatMessage.user("Refunds take five days. How long does a refund take?"),
    ),
    temperature=0,
)
SEARCH_TOOL = ToolSpec(
    name="search",
    description="Searches the passages.",
    parameters_schema={"type": "object", "properties": {"query": {"type": "string"}}},
)
CREATED: JsonValue = {"type": "response.created", "response": {"id": "resp-1"}}
COMPLETED: JsonValue = {"type": "response.completed", "response": {"id": "resp-1"}}


class SessionTokens:
    """The tokens of one signed-in account, renewed without OpenAI."""

    def __init__(self) -> None:
        self.rejected: list[str] = []

    async def current(self) -> SecretStr:
        return SecretStr(FIRST_TOKEN)

    async def renewed(self, *, rejected: SecretStr) -> SecretStr:
        self.rejected.append(rejected.get_secret_value())
        return SecretStr(RENEWED_TOKEN)


@pytest.fixture
async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


@pytest.fixture
def tokens() -> SessionTokens:
    return SessionTokens()


def plan_model(
    lane: Lane,
    http_client: httpx.AsyncClient,
    tokens: SessionTokens,
    *,
    attempts: int = 1,
    timeout_seconds: float = 30,
) -> ChatGPTPlanLanguageModel:
    return ChatGPTPlanLanguageModel(
        http_client=http_client,
        tokens=tokens,
        model="gpt-5.5",
        timeout_seconds=timeout_seconds,
        call_attempts=CallAttempts.fixed(attempts),
        api_price=API_PRICE,
        api_base=f"{lane.base_url()}/chatgpt",
    )


def message_item(text: str) -> JsonValue:
    content: JsonValue = [{"type": "output_text", "text": text}]
    return {
        "type": "response.output_item.done",
        "item": {"type": "message", "role": "assistant", "content": content},
    }


def call_item(arguments: str) -> JsonValue:
    return {
        "type": "response.output_item.done",
        "item": {
            "type": "function_call",
            "call_id": "call-1",
            "namespace": "ragson",
            "name": "search",
            "arguments": arguments,
        },
    }


def failed(code: str) -> JsonValue:
    return {"type": "response.failed", "response": {"error": {"code": code, "message": "no"}}}


def refusal(code: str) -> JsonValue:
    return {"error": {"code": code, "message": f"refused {FIRST_TOKEN}"}}


def sent_bodies(lane: Lane) -> list[dict[str, JsonValue]]:
    return [json.loads(request.body) for request in lane.requests_to(ROUTE)]


def sent_tokens(lane: Lane) -> Sequence[str]:
    return [request.headers["Authorization"] for request in lane.requests_to(ROUTE)]


async def test_an_answer_arrives_whole_with_the_api_price_as_an_estimate(
    lane: Lane, http_client, tokens
):
    result = await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert result.text == "Refunds take five days [policies/refunds.md]."
    assert result.finish_reason == "stop"
    assert result.usage.cost_usd == pytest.approx(0.0264)
    assert result.usage.cost_is_estimated is True


async def test_an_answer_without_a_token_count_has_an_unknown_cost(lane: Lane, http_client, tokens):
    lane.stream_next(ROUTE, [CREATED, message_item("Five days."), COMPLETED])

    result = await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert result.text == "Five days."
    assert result.usage.cost_usd is None


async def test_the_request_holds_only_fields_that_the_plan_accepts(lane: Lane, http_client, tokens):
    question = QUESTION.model_copy(update={"tools": (SEARCH_TOOL,), "tool_choice": "required"})

    await plan_model(lane, http_client, tokens).complete(question)

    function = {
        "type": "function",
        "name": "search",
        "description": "Searches the passages.",
        "parameters": SEARCH_TOOL.parameters_schema,
        "strict": False,
    }
    assert sent_bodies(lane) == [
        {
            "model": "gpt-5.5",
            "store": False,
            "stream": True,
            "instructions": "Answer from the passages.",
            "input": [
                {
                    "type": "message",
                    "role": "user",
                    "content": [
                        {
                            "type": "input_text",
                            "text": "Refunds take five days. How long does a refund take?",
                        }
                    ],
                }
            ],
            "tools": [
                {
                    "type": "namespace",
                    "name": "ragson",
                    "description": "The tools of this task.",
                    "tools": [function],
                }
            ],
            "tool_choice": "required",
        }
    ]


async def test_a_conversation_with_an_image_and_a_tool_result_keeps_every_part(
    lane: Lane, http_client, tokens
):
    call = ToolCall(call_id="call-1", name="search", arguments={"query": "refund"})
    image = ImagePart(media_type="image/png", data=b"page")
    conversation = CompletionRequest(
        messages=(
            ChatMessage(role="user", content="Read this.", images=(image,)),
            ChatMessage(role="assistant", content=None, tool_calls=(call,)),
            ChatMessage(role="tool", content="Five days.", tool_call_id="call-1"),
        ),
        temperature=0,
    )

    await plan_model(lane, http_client, tokens).complete(conversation)

    assert sent_bodies(lane)[0]["input"] == [
        {
            "type": "message",
            "role": "user",
            "content": [
                {"type": "input_text", "text": "Read this."},
                {
                    "type": "input_image",
                    "detail": "auto",
                    "image_url": "data:image/png;base64,cGFnZQ==",
                },
            ],
        },
        {
            "type": "function_call",
            "call_id": "call-1",
            "namespace": "ragson",
            "name": "search",
            "arguments": '{"query": "refund"}',
        },
        {"type": "function_call_output", "call_id": "call-1", "output": "Five days."},
    ]


async def test_a_tool_call_arrives_with_its_arguments(lane: Lane, http_client, tokens):
    lane.stream_next(ROUTE, [CREATED, call_item('{"query": "refund"}'), COMPLETED])

    result = await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert result.finish_reason == "tool_calls"
    assert result.tool_calls == (
        ToolCall(call_id="call-1", name="search", arguments={"query": "refund"}),
    )


async def test_broken_tool_arguments_are_an_error_that_names_the_tool(
    lane: Lane, http_client, tokens
):
    lane.stream_next(ROUTE, [CREATED, call_item('{"query": "ref'), COMPLETED])

    with pytest.raises(MalformedToolArgumentsError, match="search"):
        await plan_model(lane, http_client, tokens).complete(QUESTION)


async def test_an_answer_that_the_output_limit_cut_says_so(lane: Lane, http_client, tokens):
    incomplete: JsonValue = {
        "type": "response.incomplete",
        "response": {"incomplete_details": {"reason": "max_output_tokens"}},
    }
    lane.stream_next(ROUTE, [message_item("Refunds take"), call_item('{"que'), incomplete])

    result = await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert (result.text, result.finish_reason, result.tool_calls) == ("Refunds take", "length", ())


@pytest.mark.parametrize(
    "events",
    [
        pytest.param([CREATED, message_item("Refunds take")], id="ends early"),
        pytest.param([CREATED, failed("server_error")], id="fails"),
        pytest.param([CREATED, {"type": "error", "code": "server_error"}], id="error event"),
    ],
)
async def test_a_broken_stream_is_an_error_after_one_request(
    lane: Lane, http_client, tokens, events
):
    lane.stream_next(ROUTE, events)

    with pytest.raises(LanguageModelRequestError):
        await plan_model(lane, http_client, tokens, attempts=3).complete(QUESTION)

    assert len(lane.requests_to(ROUTE)) == 1


async def test_a_model_that_answers_too_late_is_asked_once(lane: Lane, http_client, tokens):
    lane.answer_next(ROUTE, {}, delay_seconds=2)

    with pytest.raises(LanguageModelRequestError):
        await plan_model(lane, http_client, tokens, attempts=3, timeout_seconds=0.3).complete(
            QUESTION
        )

    assert len(lane.requests_to(ROUTE)) == 1


async def test_a_plan_limit_stops_after_one_request(lane: Lane, http_client, tokens):
    lane.answer_next(ROUTE, refusal(LIMIT_CODE), status=429)

    with pytest.raises(LanguageModelPlanLimitError):
        await plan_model(lane, http_client, tokens, attempts=3).complete(QUESTION)

    assert len(lane.requests_to(ROUTE)) == 1


async def test_a_plan_limit_inside_the_stream_is_a_plan_limit(lane: Lane, http_client, tokens):
    lane.stream_next(ROUTE, [CREATED, failed(LIMIT_CODE)])

    with pytest.raises(LanguageModelPlanLimitError):
        await plan_model(lane, http_client, tokens).complete(QUESTION)


async def test_a_plan_limit_ends_the_evidence_judge(lane: Lane, http_client, tokens):
    lane.answer_next(ROUTE, refusal(LIMIT_CODE), status=429)
    judge = EvidenceJudgeReranker(judge_language_model=plan_model(lane, http_client, tokens))
    refunds = RetrievedChunk(
        chunk_id="refunds",
        knowledge_base_id="shop",
        concept_path="policies/refunds.md",
        ordinal=0,
        text="A refund takes five days.",
        content_hash="refunds",
        score=0.6,
    )

    with pytest.raises(ProviderAccountPausedError):
        await judge.rerank(RerankRequest(query="How long?", chunks=(refunds,), top_k=1))


@pytest.mark.parametrize(
    ("status", "code"),
    [(429, "rate_limit_exceeded"), (503, "subscription_sharing_usage_unavailable")],
)
async def test_a_short_failure_before_the_stream_is_tried_again(
    lane: Lane, http_client, tokens, status, code
):
    lane.answer_next(ROUTE, refusal(code), status=status, headers={"Retry-After": "0"})

    result = await plan_model(lane, http_client, tokens, attempts=2).complete(QUESTION)

    assert result.finish_reason == "stop"


async def test_an_expired_token_is_renewed_once(lane: Lane, http_client, tokens):
    lane.fail_once(ROUTE, status=401)

    await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert tokens.rejected == [FIRST_TOKEN]
    assert sent_tokens(lane) == [f"Bearer {FIRST_TOKEN}", f"Bearer {RENEWED_TOKEN}"]


async def test_a_second_rejection_stops_the_whole_job(lane: Lane, http_client, tokens):
    lane.fail_once(ROUTE, status=401)
    lane.fail_once(ROUTE, status=401)

    with pytest.raises(LanguageModelAccountRefusedError):
        await plan_model(lane, http_client, tokens, attempts=3).complete(QUESTION)

    assert len(lane.requests_to(ROUTE)) == 2


async def test_a_refused_account_stops_the_whole_job_and_hides_the_token(
    lane: Lane, http_client, tokens
):
    lane.answer_next(ROUTE, refusal("subscription_sharing_user_not_eligible"), status=403)

    with pytest.raises(LanguageModelAccountRefusedError) as raised:
        await plan_model(lane, http_client, tokens).complete(QUESTION)

    assert "refused" in str(raised.value)
    assert FIRST_TOKEN not in str(raised.value)


async def test_a_refusal_in_plain_text_still_names_its_cause(lane: Lane, http_client, tokens):
    lane.answer_next(ROUTE, {"detail": "Unsupported parameter: tools"}, status=400)

    with pytest.raises(LanguageModelRequestError, match="Unsupported parameter: tools"):
        await plan_model(lane, http_client, tokens).complete(QUESTION)


async def test_the_model_list_holds_only_visible_models(lane: Lane, http_client):
    models = await fetch_chatgpt_plan_models(
        http_client,
        access_token=SecretStr(FIRST_TOKEN),
        timeout_seconds=5,
        api_base=f"{lane.base_url()}/chatgpt",
    )

    assert models == ["gpt-5.5", "gpt-5.4-mini"]
