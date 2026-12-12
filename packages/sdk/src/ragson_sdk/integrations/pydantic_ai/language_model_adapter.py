import asyncio
from typing import override

from pydantic_ai.messages import InstructionPart, ModelMessage, ModelResponse, TextPart
from pydantic_ai.models import Model, ModelRequestParameters
from pydantic_ai.settings import ModelSettings

from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.pydantic_ai.messages import chat_messages, model_response, tool_specs
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import MalformedToolArgumentsError
from ragson_sdk.language_models.schemas import CompletionRequest, ToolChoice

ADAPTER_SYSTEM = "ragson-sdk"
MALFORMED_TOOL_ARGUMENTS_REPLY = (
    "Your tool call arguments were not valid JSON; call the tool again with valid arguments."
)


def _tool_choice(parameters: ModelRequestParameters, *, has_tools: bool) -> ToolChoice | None:
    if not has_tools:
        return None
    return "auto" if parameters.allow_text_output else "required"


# Without text output a text reply makes Pydantic AI ask for the tool call again, so malformed
# tool arguments become a retry; an agent that accepts text would take the reply as its answer.
class LanguageModelAgentModel(Model):
    def __init__(
        self,
        *,
        language_model: LanguageModel,
        prompt_name: str,
        prompt_version: str | None = None,
    ) -> None:
        super().__init__()
        self._language_model = language_model
        self._prompt_name = prompt_name
        self._prompt_version = prompt_version
        self.usage = ModelUsage()

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @property
    @override
    def system(self) -> str:
        return ADAPTER_SYSTEM

    @property
    @override
    def provider(self) -> None:
        return None

    @override
    async def request(
        self,
        messages: list[ModelMessage],
        model_settings: ModelSettings | None,
        model_request_parameters: ModelRequestParameters,
    ) -> ModelResponse:
        merged_settings, parameters = self.prepare_request(model_settings, model_request_parameters)
        instruction_parts = self._get_instruction_parts(messages, parameters) or []
        tools = tool_specs(parameters)
        completion_request = CompletionRequest(
            messages=chat_messages(messages, InstructionPart.join(instruction_parts)),
            tools=tools,
            prompt_name=self._prompt_name,
            prompt_version=self._prompt_version,
            tool_choice=_tool_choice(parameters, has_tools=bool(tools)),
            temperature=(merged_settings or {}).get("temperature"),
        )
        try:
            completion = await asyncio.to_thread(self._language_model.complete, completion_request)
        except MalformedToolArgumentsError:
            if parameters.allow_text_output:
                raise
            return ModelResponse(
                parts=[TextPart(MALFORMED_TOOL_ARGUMENTS_REPLY)], model_name=self.model_name
            )
        self.usage = self.usage.plus(completion.usage)
        return model_response(completion, self.model_name)
