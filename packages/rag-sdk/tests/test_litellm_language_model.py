from types import SimpleNamespace

import pytest

from rag_sdk.core.call_attempts import CallAttempts
from rag_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from rag_sdk.integrations.litellm.runtime import get_litellm
from rag_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest

ROUTED_MODEL = "openai/gpt-4.1"


class RecordingCompletion:
    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    def __call__(self, **arguments: object) -> SimpleNamespace:
        self.calls.append(arguments)
        message = SimpleNamespace(content="Paris", tool_calls=None)
        return SimpleNamespace(
            choices=[SimpleNamespace(message=message, finish_reason="stop")],
            usage=SimpleNamespace(prompt_tokens=10, completion_tokens=2),
        )


@pytest.fixture
def recording_completion(monkeypatch: pytest.MonkeyPatch) -> RecordingCompletion:
    completion = RecordingCompletion()
    monkeypatch.setattr(get_litellm(), "completion", completion)
    return completion


def language_model(*, accepts_temperature: bool = True) -> LiteLLMLanguageModel:
    return LiteLLMLanguageModel(
        call_arguments=LiteLLMCallArguments(
            model=ROUTED_MODEL, keyword_arguments={}, secret_values=()
        ),
        display_model_name=ROUTED_MODEL,
        call_attempts=CallAttempts(default=lambda: 1),
        accepts_temperature=accepts_temperature,
    )


def request(temperature: float | None) -> CompletionRequest:
    return CompletionRequest(
        messages=(ChatMessage.user("Capital of France?"),), temperature=temperature
    )


def test_the_request_temperature_reaches_litellm(recording_completion: RecordingCompletion):
    language_model().complete(request(0.1))

    assert recording_completion.calls[0]["temperature"] == 0.1


def test_no_temperature_is_sent_when_the_request_has_none(
    recording_completion: RecordingCompletion,
):
    language_model().complete(request(None))

    assert "temperature" not in recording_completion.calls[0]


def test_a_model_that_refuses_a_temperature_gets_none(
    recording_completion: RecordingCompletion,
):
    language_model(accepts_temperature=False).complete(request(0.1))

    assert "temperature" not in recording_completion.calls[0]
