from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.prompt_versions import record_prompt_version
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.schemas import (
    CompletionRequest,
    CompletionResult,
    LanguageModelName,
)
from ragson_sdk.tracing.payloads import completion_payload, messages_payload, observation_usage
from ragson_sdk.tracing.schemas import GenerationRequest, ObservationUpdate


class LanguageModel(ModelBackedComponent):
    family: ClassVar[str] = "language_model"
    name: ClassVar[LanguageModelName]

    @property
    def accepts_temperature(self) -> bool:
        return True

    @final
    async def complete(self, request: CompletionRequest) -> CompletionResult:
        metadata: JsonObject = {
            "component": self.name,
            "tools": [tool.name for tool in request.tools],
        }
        if request.prompt_name is not None:
            metadata["prompt"] = request.prompt_name
        if request.prompt_name is not None and request.prompt_version is not None:
            metadata["prompt_version"] = request.prompt_version
            record_prompt_version(request.prompt_name, request.prompt_version)
        if request.tool_choice is not None:
            metadata["tool_choice"] = request.tool_choice
        if request.temperature is not None:
            metadata["temperature"] = request.temperature
        generation = GenerationRequest(
            name=self.span_name("complete"),
            model=self.model_name,
            input=messages_payload(request.messages),
            metadata=metadata,
        )
        with self._tracing.generation(generation) as observation:
            result = await self._complete(request)
            observation.update(
                ObservationUpdate(
                    output=completion_payload(result),
                    metadata={"finish_reason": result.finish_reason},
                    usage=observation_usage(result.usage),
                )
            )
            return result

    @abstractmethod
    async def _complete(self, request: CompletionRequest) -> CompletionResult: ...
