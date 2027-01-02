import json
from functools import partial
from typing import override

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import JsonObject, ModelPrice, ModelUsage
from ragson_sdk.integrations.litellm.costs import completion_cost_usd, reported_token_count
from ragson_sdk.integrations.litellm.error_translation import translated_litellm_errors
from ragson_sdk.integrations.litellm.retries import call_with_retries
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import (
    DEFAULT_RANDOM_SEED,
    ChatToolCallPayload,
    LiteLLMCallArguments,
)
from ragson_sdk.integrations.litellm.subscription_calls import (
    conversation_id,
    supported_tool_choice,
    translated_plan_limits,
)
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import (
    LanguageModelAuthenticationError,
    LanguageModelPlanLimitError,
    LanguageModelRateLimitError,
    LanguageModelRequestError,
)
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    CompletionResult,
    LanguageModelName,
    ToolCall,
    ToolSpec,
)
from ragson_sdk.language_models.tool_arguments import parsed_tool_arguments
from ragson_sdk.tracing.base import TracingRuntime

EXTRA_HEADERS_ARGUMENT = "extra_headers"


def to_sdk_message(message: ChatMessage) -> JsonObject:
    sdk_message: JsonObject = {"role": message.role, "content": message.content}
    if message.images:
        sdk_message["content"] = [
            {"type": "text", "text": message.content or ""},
            *(
                {"type": "image_url", "image_url": {"url": image.data_uri}}
                for image in message.images
            ),
        ]
    if message.tool_call_id is not None:
        sdk_message["tool_call_id"] = message.tool_call_id
    if message.tool_calls:
        sdk_message["tool_calls"] = [
            {
                "id": call.call_id,
                "type": "function",
                "function": {
                    "name": call.name,
                    "arguments": json.dumps(call.arguments, ensure_ascii=False),
                },
            }
            for call in message.tool_calls
        ]
    return sdk_message


def to_tool_call(sdk_tool_call: ChatToolCallPayload) -> ToolCall:
    tool_name = sdk_tool_call.function.name
    return ToolCall(
        call_id=sdk_tool_call.id,
        name=tool_name,
        arguments=parsed_tool_arguments(sdk_tool_call.function.arguments, tool_name=tool_name),
    )


def cached_prompt_tokens(usage: object) -> int:
    return reported_token_count(getattr(usage, "prompt_tokens_details", None), "cached_tokens")


def cache_write_prompt_tokens(usage: object) -> int:
    return reported_token_count(getattr(usage, "prompt_tokens_details", None), "cache_write_tokens")


def to_tool_spec(tool: ToolSpec) -> JsonObject:
    return {
        "type": "function",
        "function": {
            "name": tool.name,
            "description": tool.description,
            "parameters": tool.parameters_schema,
        },
    }


class LiteLLMLanguageModel(LanguageModel):
    name = LanguageModelName.LITELLM

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        call_attempts: CallAttempts,
        random_seed: int = DEFAULT_RANDOM_SEED,
        generation_options: JsonObject | None = None,
        accepts_temperature: bool = True,
        connection_price: ModelPrice | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._call_arguments = call_arguments
        self._display_model_name = display_model_name
        self._call_attempts = call_attempts
        self._random_seed = random_seed
        self._generation_options = dict(generation_options or {})
        self._accepts_temperature = accepts_temperature
        self._connection_price = connection_price

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @property
    @override
    def accepts_temperature(self) -> bool:
        return self._accepts_temperature

    @property
    def _extra_headers(self) -> JsonObject:
        headers = self._call_arguments.keyword_arguments.get(EXTRA_HEADERS_ARGUMENT)
        return headers if isinstance(headers, dict) else {}

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        litellm = get_litellm()
        subscription = self._call_arguments.subscription
        completion_arguments: JsonObject = {
            "model": self._call_arguments.model,
            "messages": [to_sdk_message(message) for message in request.messages],
            "num_retries": 0,
            **self._generation_options,
            **self._call_arguments.keyword_arguments,
        }
        if request.temperature is not None and self._accepts_temperature:
            completion_arguments["temperature"] = request.temperature
        if request.tools:
            completion_arguments["tools"] = [to_tool_spec(tool) for tool in request.tools]
            if request.tool_choice is not None:
                completion_arguments["tool_choice"] = supported_tool_choice(
                    request.tool_choice, subscription
                )
        if subscription is not None and subscription.conversation_header is not None:
            completion_arguments[EXTRA_HEADERS_ARGUMENT] = {
                **self._extra_headers,
                subscription.conversation_header: conversation_id(request.messages),
            }
        with (
            translated_litellm_errors(
                operation="chat request",
                secret_values=self._call_arguments.secret_values,
                request_error_type=LanguageModelRequestError,
                rate_limit_error_type=LanguageModelRateLimitError,
                authentication_error_type=LanguageModelAuthenticationError,
            ),
            translated_plan_limits(self._call_arguments, error_type=LanguageModelPlanLimitError),
        ):
            completion = await call_with_retries(
                partial(litellm.acompletion, **completion_arguments),
                call_attempts=self._call_attempts,
                random_seed=self._random_seed,
                subscription=subscription,
            )
        choice = completion.choices[0]
        usage = getattr(completion, "usage", None)
        prompt_tokens = usage.prompt_tokens if usage else 0
        completion_tokens = usage.completion_tokens if usage else 0
        return CompletionResult(
            content=choice.message.content,
            tool_calls=tuple(to_tool_call(call) for call in choice.message.tool_calls or ()),
            finish_reason=choice.finish_reason or "",
            usage=ModelUsage(
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                cached_prompt_tokens=cached_prompt_tokens(usage),
                cost_usd=completion_cost_usd(
                    getattr(completion, "_hidden_params", None),
                    self._call_arguments.model,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    connection_price=self._connection_price,
                    cache_read_tokens=cached_prompt_tokens(usage),
                    cache_write_tokens=cache_write_prompt_tokens(usage),
                ),
                cost_is_estimated=subscription is not None,
                calls=1,
            ),
        )
