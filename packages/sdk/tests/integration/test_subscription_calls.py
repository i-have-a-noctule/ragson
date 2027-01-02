"""Calls that a subscription pays for, over real HTTP.

Catches:
- a plan limit that is called again and again, because it looks like a short rate limit
- a short rate limit that stops a whole experiment, although the next call works
- a plan limit that a scoring step turns into a missing score, so the comparison is false
- a list price that reads as real money although the plan paid
- an API key in the text of a plan limit
- an agent whose turns look like many short conversations, or two questions that look like one
- a structured answer that fails on a model that can not be forced to call a tool
"""

import json
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from pydantic import JsonValue

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.errors import ProviderPlanLimitError
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.embeddings.errors import EmbeddingError
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.evaluation.evaluators.decision_answer_judge import DecisionAnswerJudge
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.evaluation.schemas import (
    AnswerJudgmentRequest,
    CustomEvaluationRequest,
    CustomEvaluatorDefinition,
    EvaluatorVariables,
)
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments, SubscriptionCallRules
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    ToolChoice,
    ToolSpec,
)
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.schemas import RerankRequest
from ragson_testkit.wiremock import Lane

API_KEY = "sk-plan-secret"
# The errors of both plans, as they arrive.
PLAN_LIMIT: JsonValue = {
    "type": "error",
    "error": {"type": "GoUsageLimitError", "message": f"Limit reached for {API_KEY}"},
}
# LiteLLM drops the type of a chat 403, so the message must be enough.
NO_PLAN: JsonValue = {
    "type": "error",
    "error": {"type": "EntitlementError", "message": "OpenCode Go subscription required"},
}
NO_CREDIT: JsonValue = {"error": "you need more credits"}
RULES = SubscriptionCallRules(
    name="OpenCode Go subscription",
    plan_limit_pattern_by_status={
        429: "GoUsageLimitError",
        403: "EntitlementError|subscription required",
        402: "",
    },
)
PRICE = ModelPrice(input_cost_per_token=0.001, output_cost_per_token=0.002)
QUESTION = CompletionRequest(
    messages=(ChatMessage.system("Answer briefly."), ChatMessage.user("How long is a refund?"))
)
CRITERIA = {"true": "It is about refunds.", "false": "It is not."}
DECISION = DecisionRequest(
    context={"text": "A refund takes five days."},
    questions=(
        DecisionQuestion(question_id="refunds", instructions="Refunds?", criteria=CRITERIA),
    ),
)
TEXT = EmbeddingRequest(texts=("the refund rule",), input_type="document")
PASSAGE = RetrievedChunk(
    chunk_id="refunds",
    knowledge_base_id="shop",
    concept_path="refunds",
    ordinal=0,
    text="A refund takes five days.",
    content_hash="refunds",
    score=0.5,
)


def call_arguments(
    lane: Lane, model: str, *, rules: SubscriptionCallRules | None = RULES, scenario: str = "ok"
) -> LiteLLMCallArguments:
    return LiteLLMCallArguments(
        model=model,
        keyword_arguments={"api_key": API_KEY, "api_base": lane.base_url(scenario)},
        secret_values=(API_KEY,),
        subscription=rules,
    )


def chat_model(
    lane: Lane, *, rules: SubscriptionCallRules | None = RULES, scenario: str = "ok"
) -> LiteLLMLanguageModel:
    return LiteLLMLanguageModel(
        call_arguments=call_arguments(lane, "openai/careful", rules=rules, scenario=scenario),
        display_model_name="careful",
        call_attempts=CallAttempts.fixed(2),
        connection_price=PRICE,
    )


def decision_model(lane: Lane) -> LiteLLMDecisionModel:
    return LiteLLMDecisionModel(
        call_arguments=call_arguments(lane, "hosted_vllm/topic-judge"),
        display_model_name="topic-judge",
        call_attempts=CallAttempts.fixed(2),
        connection_price=PRICE,
    )


def embedding_model(lane: Lane) -> LiteLLMEmbeddingModel:
    return LiteLLMEmbeddingModel(
        call_arguments=call_arguments(lane, "openai/topic-embedding"),
        display_model_name="topic-embedding",
        batch_size=16,
        call_attempts=CallAttempts.fixed(2),
        connection_price=PRICE,
    )


async def rerank(lane: Lane) -> object:
    request = RerankRequest(query="How long is a refund?", chunks=(PASSAGE,), top_k=1)
    return await DecisionReranker(decision_model=decision_model(lane)).rerank(request)


async def judge(lane: Lane) -> object:
    request = AnswerJudgmentRequest(
        question="How long is a refund?", answer="Five days.", context_texts=(PASSAGE.text,)
    )
    return await DecisionAnswerJudge(decision_model=decision_model(lane)).judge(request)


async def score_own_metric(lane: Lane) -> object:
    request = CustomEvaluationRequest(
        evaluator=CustomEvaluatorDefinition(
            evaluator_id="concise",
            name="Concise",
            instruction="Is {{answer}} short?",
            pass_criterion="It is short.",
            fail_criterion="It is long.",
        ),
        variables=EvaluatorVariables(
            question="How long is a refund?",
            answer="Five days.",
            cited_answer="Five days.",
            passages=PASSAGE.text,
        ),
    )
    return await DecisionCustomEvaluator(decision_model=decision_model(lane)).evaluate_answer(
        request
    )


PaidCall = Callable[[Lane], Awaitable[Any]]
every_model = pytest.mark.parametrize(
    ("call", "route"),
    [
        pytest.param(
            lambda lane: chat_model(lane).complete(QUESTION), "chat/completions", id="chat"
        ),
        pytest.param(
            lambda lane: decision_model(lane).decide(DECISION), "systemone", id="decision"
        ),
        pytest.param(lambda lane: embedding_model(lane).embed(TEXT), "embeddings", id="embedding"),
    ],
)
every_step = pytest.mark.parametrize("step", [rerank, judge, score_own_metric])


@pytest.mark.parametrize(
    ("status", "body"),
    [(429, PLAN_LIMIT), (403, NO_PLAN), (402, NO_CREDIT)],
    ids=["429", "403", "402"],
)
@every_model
async def test_a_plan_limit_sends_one_request_and_hides_the_key(
    lane: Lane, call: PaidCall, route: str, status: int, body: JsonValue
):
    lane.answer_next(route, body, status=status, headers={"Retry-After": "0"})

    with pytest.raises(ProviderPlanLimitError, match="OpenCode Go subscription") as raised:
        await call(lane)

    assert API_KEY not in str(raised.value)
    assert len(lane.requests_to(route)) == 1


@every_model
async def test_a_short_rate_limit_is_tried_again(lane: Lane, call: PaidCall, route: str):
    lane.fail_once(route, status=429)

    result = await call(lane)

    assert result.usage.calls == 1
    assert len(lane.requests_to(route)) == 2


@every_model
async def test_the_list_price_is_marked_as_an_estimate(lane: Lane, call: PaidCall, route: str):
    result = await call(lane)

    assert result.usage.cost_usd > 0
    assert result.usage.cost_is_estimated is True


@every_step
async def test_a_plan_limit_leaves_each_scoring_step(
    lane: Lane, step: Callable[[Lane], Awaitable[object]]
):
    lane.answer_next("systemone", PLAN_LIMIT, status=429)

    with pytest.raises(ProviderPlanLimitError):
        await step(lane)


async def test_a_plan_limit_keeps_the_vectors_that_an_index_build_paid(lane: Lane):
    """The ingestion saves the finished vectors only for an EmbeddingError."""
    lane.answer_next("embeddings", PLAN_LIMIT, status=429)

    with pytest.raises(EmbeddingError):
        await embedding_model(lane).embed(TEXT)


@pytest.mark.parametrize(("lasting_limit_pauses", "is_plan_limit"), [(True, True), (False, False)])
async def test_a_rate_limit_that_lasts_pauses_only_a_plan_with_no_own_error(
    lane: Lane, *, lasting_limit_pauses: bool, is_plan_limit: bool
):
    rules = RULES.model_copy(update={"rate_limit_is_plan_limit": lasting_limit_pauses})

    with pytest.raises(LanguageModelRequestError) as raised:
        await chat_model(lane, rules=rules, scenario="rate-limited").complete(QUESTION)

    assert isinstance(raised.value, ProviderPlanLimitError) is is_plan_limit
    assert len(lane.requests_to("chat/completions")) == 2


async def test_a_missing_credit_of_an_api_key_is_no_plan_limit(lane: Lane):
    lane.answer_next("chat/completions", NO_CREDIT, status=402)

    with pytest.raises(LanguageModelRequestError) as raised:
        await chat_model(lane, rules=None).complete(QUESTION)

    assert not isinstance(raised.value, ProviderPlanLimitError)


async def test_each_turn_of_an_agent_names_one_conversation(lane: Lane):
    model = chat_model(lane, rules=RULES.model_copy(update={"conversation_header": "x-session"}))
    next_turn = CompletionRequest(
        messages=(*QUESTION.messages, ChatMessage(role="assistant", content="Searching."))
    )
    other_question = CompletionRequest(
        messages=(QUESTION.messages[0], ChatMessage.user("How much is shipping?"))
    )

    await model.complete(QUESTION)
    await model.complete(next_turn)
    await model.complete(other_question)

    first, second, other = (
        request.headers["x-session"] for request in lane.requests_to("chat/completions")
    )
    assert first == second
    assert other != first


async def test_the_conversation_header_keeps_the_name_of_the_client(lane: Lane):
    arguments = call_arguments(
        lane,
        "openai/careful",
        rules=RULES.model_copy(update={"conversation_header": "x-session"}),
    )
    model = LiteLLMLanguageModel(
        call_arguments=arguments.model_copy(
            update={
                "keyword_arguments": {
                    **arguments.keyword_arguments,
                    "extra_headers": {"User-Agent": "ragson/1.0"},
                }
            }
        ),
        display_model_name="careful",
        call_attempts=CallAttempts.fixed(1),
    )

    await model.complete(QUESTION)

    (sent,) = lane.requests_to("chat/completions")
    assert sent.headers["User-Agent"] == "ragson/1.0"
    assert len(sent.headers["x-session"]) == 32


@pytest.mark.parametrize(
    ("choices", "sent_choice"), [(("auto",), "auto"), (("auto", "required"), "required")]
)
async def test_a_model_that_can_not_be_forced_gets_a_free_tool_choice(
    lane: Lane, choices: tuple[ToolChoice, ...], sent_choice: str
):
    model = chat_model(lane, rules=RULES.model_copy(update={"tool_choices": choices}))
    request = CompletionRequest(
        messages=QUESTION.messages,
        tools=(ToolSpec(name="answer", description="Answers.", parameters_schema={}),),
        tool_choice="required",
    )

    await model.complete(request)

    (sent,) = lane.requests_to("chat/completions")
    assert json.loads(sent.body)["tool_choice"] == sent_choice
