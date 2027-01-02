from collections.abc import Iterator, Sequence

from pydantic_ai.messages import (
    BinaryContent,
    ModelMessage,
    ModelRequest,
    ModelResponse,
    ModelResponsePart,
    RetryPromptPart,
    SystemPromptPart,
    TextPart,
    ToolCallPart,
    ToolReturnPart,
    UserPromptPart,
)
from pydantic_ai.models import ModelRequestParameters
from pydantic_ai.usage import RequestUsage

from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionResult,
    ImagePart,
    ToolCall,
    ToolSpec,
)

TEXT_PART_SEPARATOR = "\n"


def _request_messages(request: ModelRequest) -> Iterator[ChatMessage]:
    for part in request.parts:
        if isinstance(part, SystemPromptPart):
            yield ChatMessage.system(part.content)
        elif isinstance(part, UserPromptPart):
            yield _user_message(part)
        elif isinstance(part, ToolReturnPart):
            yield ChatMessage(
                role="tool", tool_call_id=part.tool_call_id, content=part.model_response_str()
            )
        else:
            yield _retry_message(part)


def _user_message(part: UserPromptPart) -> ChatMessage:
    if isinstance(part.content, str):
        return ChatMessage.user(part.content)
    texts = [content for content in part.content if isinstance(content, str)]
    images = tuple(
        ImagePart.model_validate({"media_type": content.media_type, "data": content.data})
        for content in part.content
        if isinstance(content, BinaryContent)
    )
    holds_other_content = len(texts) + len(images) != len(part.content)
    if holds_other_content:
        raise TypeError("agents send text and images only")
    return ChatMessage(role="user", content=TEXT_PART_SEPARATOR.join(texts), images=images)


def _retry_message(part: RetryPromptPart) -> ChatMessage:
    if part.tool_name is None:
        return ChatMessage.user(part.model_response())
    return ChatMessage(role="tool", tool_call_id=part.tool_call_id, content=part.model_response())


def _response_message(response: ModelResponse) -> ChatMessage:
    texts = [part.content for part in response.parts if isinstance(part, TextPart)]
    tool_calls = tuple(
        ToolCall(call_id=part.tool_call_id, name=part.tool_name, arguments=part.args_as_dict())
        for part in response.parts
        if isinstance(part, ToolCallPart)
    )
    return ChatMessage(
        role="assistant",
        content=TEXT_PART_SEPARATOR.join(texts) if texts else None,
        tool_calls=tool_calls,
    )


def chat_messages(
    messages: Sequence[ModelMessage], instructions: str | None
) -> tuple[ChatMessage, ...]:
    instruction_messages = [ChatMessage.system(instructions)] if instructions else []
    conversation = [
        chat_message
        for message in messages
        for chat_message in (
            _request_messages(message)
            if isinstance(message, ModelRequest)
            else (_response_message(message),)
        )
    ]
    return (*instruction_messages, *conversation)


def tool_specs(parameters: ModelRequestParameters) -> tuple[ToolSpec, ...]:
    return tuple(
        ToolSpec(
            name=tool.name,
            description=tool.description or "",
            parameters_schema=tool.parameters_json_schema,
        )
        for tool in (*parameters.function_tools, *parameters.output_tools)
    )


def model_response(completion: CompletionResult, model_name: str) -> ModelResponse:
    text_parts: list[ModelResponsePart] = (
        [TextPart(completion.content)] if completion.content else []
    )
    tool_call_parts: list[ModelResponsePart] = [
        ToolCallPart(tool_name=call.name, args=dict(call.arguments), tool_call_id=call.call_id)
        for call in completion.tool_calls
    ]
    return ModelResponse(
        parts=[*text_parts, *tool_call_parts],
        usage=RequestUsage(
            input_tokens=completion.usage.prompt_tokens,
            output_tokens=completion.usage.completion_tokens,
        ),
        model_name=model_name,
    )
