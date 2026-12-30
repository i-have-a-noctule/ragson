"""The decision call that judges an answer, over real HTTP.

Catches:
- a judge that skips a question, so a metric has no score and nobody sees it
- a probability outside 0 to 1 that breaks the verdict
- an API key in the text of an error
"""

import pytest
from pydantic import JsonValue

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.decisions.errors import (
    DecisionAuthenticationError,
    DecisionIncompleteError,
    DecisionInvalidAnswerError,
)
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_testkit.wiremock import Lane

API_KEY = "sk-decision-secret"
CRITERIA = {"true": "The answer holds the fact.", "false": "The answer misses the fact."}
JUDGE_REQUEST = DecisionRequest(
    context={"question": "How long does a refund take?", "answer": "It takes five days."},
    questions=(
        DecisionQuestion(question_id="correct", instructions="Is it correct?", criteria=CRITERIA),
        DecisionQuestion(question_id="complete", instructions="Is it complete?", criteria=CRITERIA),
    ),
)


def decision_model(lane: Lane, *, scenario: str = "ok") -> LiteLLMDecisionModel:
    return LiteLLMDecisionModel(
        call_arguments=LiteLLMCallArguments(
            model="hosted_vllm/topic-judge",
            keyword_arguments={"api_key": API_KEY, "api_base": lane.base_url(scenario)},
            secret_values=(API_KEY,),
        ),
        display_model_name="topic-judge",
        call_attempts=CallAttempts.fixed(1),
    )


def probabilities(**answers: float) -> JsonValue:
    return {
        "id": "decision-1",
        "model": "topic-judge",
        "answers": {
            question_id: {"type": "noul", "noul": probability}
            for question_id, probability in answers.items()
        },
        "usage": {"input_tokens": 5, "output_tokens": 1},
    }


async def test_each_question_gets_its_own_probability(lane: Lane):
    lane.answer_next("systemone", probabilities(complete=0.2, correct=0.9))

    result = await decision_model(lane).decide(JUDGE_REQUEST)

    assert result.probabilities == {"correct": 0.9, "complete": 0.2}
    assert (result.usage.prompt_tokens, result.usage.completion_tokens) == (5, 1)


async def test_a_question_with_no_answer_is_an_error_that_names_it(lane: Lane):
    lane.answer_next("systemone", probabilities(correct=0.9))

    with pytest.raises(DecisionIncompleteError, match="complete"):
        await decision_model(lane).decide(JUDGE_REQUEST)


async def test_a_probability_over_one_is_refused(lane: Lane):
    lane.answer_next("systemone", probabilities(correct=1.4, complete=0.2))

    with pytest.raises(DecisionInvalidAnswerError):
        await decision_model(lane).decide(JUDGE_REQUEST)


async def test_a_rejected_key_is_an_authentication_error_that_hides_the_key(lane: Lane):
    with pytest.raises(DecisionAuthenticationError) as raised:
        await decision_model(lane, scenario="unauthorized").decide(JUDGE_REQUEST)

    assert API_KEY not in str(raised.value)
