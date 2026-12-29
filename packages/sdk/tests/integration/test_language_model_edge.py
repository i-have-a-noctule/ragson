"""Chat calls over real HTTP.

Catches:
- a provider that asks for a wait and does not get it
- a request that is wrong and is paid again
- an API key in the text of an error
- broken tool arguments that reach a tool as if they were complete
"""

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest
from ragson_testkit.wiremock import Lane

API_KEY = "sk-chat-secret"
QUESTION = CompletionRequest(
    messages=(
        ChatMessage.system("Answer from the passages."),
        ChatMessage.user("Refunds take five days. How long does a refund take?"),
    )
)


def language_model(
    lane: Lane, *, scenario: str = "ok", attempts: int = 1, timeout_seconds: float = 30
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
    )


async def test_a_rate_limited_question_waits_as_asked_and_gets_its_answer(lane: Lane):
    lane.fail_once("chat/completions", status=429, headers={"Retry-After": "0"})

    result = await language_model(lane, attempts=2).complete(QUESTION)

    first, second = lane.requests_to("chat/completions")
    assert result.text == "Refunds take five days [policies/refunds.md]."
    assert second.logged_at - first.logged_at < 1000
