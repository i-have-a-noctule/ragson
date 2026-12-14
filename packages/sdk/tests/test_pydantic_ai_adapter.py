from typing import override

import pytest
from pydantic_ai import Agent

from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_sdk.language_models.errors import (
    LanguageModelAuthenticationError,
    MalformedToolArgumentsError,
)
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult, ToolCall
from ragson_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel

PROMPT_NAME = "test.prompt"
OUTPUT_TOOL = "final_result"


class Verdict(FrozenModel):
    label: str
    confidence: float


GLOSSARY_AGENT = Agent(output_type=Verdict, instructions="Classify the term.")


@GLOSSARY_AGENT.tool_plain
def define(term: str) -> str:
    return f"{term} means retrieval-augmented generation"


def output_call(call_id: str = "out") -> CompletionResult:
    return CompletionResult(
        content=None,
        tool_calls=(
            ToolCall(
                call_id=call_id, name=OUTPUT_TOOL, arguments={"label": "rag", "confidence": 0.9}
            ),
        ),
        usage=FAKE_USAGE,
    )


class FailingLanguageModel(FakeLanguageModel):
    def __init__(self, error: Exception) -> None:
        super().__init__()
        self._error = error

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        self.requests.append(request)
        if len(self.requests) == 1:
            raise self._error
        return output_call()


def adapter_for(language_model: FakeLanguageModel) -> LanguageModelAgentModel:
    return LanguageModelAgentModel(language_model=language_model, prompt_name=PROMPT_NAME)


def test_structured_output_comes_from_the_output_tool_call():
    language_model = FakeLanguageModel()
    language_model.tool_script = [output_call()]
    model = adapter_for(language_model)

    run = GLOSSARY_AGENT.run_sync("RAG", model=model)

    assert run.output == Verdict(label="rag", confidence=0.9)
    request = language_model.requests[0]
    assert request.prompt_name == PROMPT_NAME
    assert request.tool_choice == "required"
    assert [tool.name for tool in request.tools] == ["define", OUTPUT_TOOL]
    assert request.messages[0].role == "system"
    assert request.messages[0].content == "Classify the term."
    assert request.messages[1].content == "RAG"


def test_the_agent_temperature_reaches_the_completion_request():
    language_model = FakeLanguageModel()
    language_model.tool_script = [output_call()]

    GLOSSARY_AGENT.run_sync(
        "RAG", model=adapter_for(language_model), model_settings={"temperature": 0.2}
    )

    assert language_model.requests[0].temperature == 0.2


def test_function_tool_results_are_sent_back_and_usage_is_summed():
    language_model = FakeLanguageModel()
    lookup = ToolCall(call_id="lookup-1", name="define", arguments={"term": "RAG"})
    language_model.tool_script = [
        CompletionResult(content=None, tool_calls=(lookup,), usage=FAKE_USAGE),
        output_call(),
    ]
    model = adapter_for(language_model)

    run = GLOSSARY_AGENT.run_sync("RAG", model=model)

    assert run.output.label == "rag"
    follow_up = language_model.requests[1].messages
    assert follow_up[-2].tool_calls == (lookup,)
    assert follow_up[-1].role == "tool"
    assert follow_up[-1].tool_call_id == "lookup-1"
    assert follow_up[-1].content == "RAG means retrieval-augmented generation"
    assert model.usage == ModelUsage(prompt_tokens=20, completion_tokens=10, calls=2)


def test_malformed_tool_arguments_make_the_agent_retry():
    language_model = FailingLanguageModel(MalformedToolArgumentsError(tool_name=OUTPUT_TOOL))

    run = GLOSSARY_AGENT.run_sync("RAG", model=adapter_for(language_model))

    assert run.output.label == "rag"
    assert len(language_model.requests) == 2


def test_authentication_errors_propagate_out_of_the_run():
    language_model = FailingLanguageModel(LanguageModelAuthenticationError("bad key"))

    with pytest.raises(LanguageModelAuthenticationError, match="bad key"):
        GLOSSARY_AGENT.run_sync("RAG", model=adapter_for(language_model))
