import json
from collections.abc import Iterator

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall, ToolSpec

TOOL_NAMESPACE = "ragson"
TOOL_NAMESPACE_DESCRIPTION = "The tools of this task."
INSTRUCTIONS_SEPARATOR = "\n\n"


def _user_message(message: ChatMessage) -> JsonObject:
    content: list[JsonValue] = [{"type": "input_text", "text": message.content or ""}]
    content.extend(
        {"type": "input_image", "detail": "auto", "image_url": image.data_uri}
        for image in message.images
    )
    return {"type": "message", "role": "user", "content": content}


def _function_call(call: ToolCall) -> JsonObject:
    return {
        "type": "function_call",
        "call_id": call.call_id,
        "namespace": TOOL_NAMESPACE,
        "name": call.name,
        "arguments": json.dumps(call.arguments, ensure_ascii=False),
    }


def _assistant_items(message: ChatMessage) -> Iterator[JsonObject]:
    if message.content:
        yield {
            "type": "message",
            "role": "assistant",
            "content": [{"type": "output_text", "text": message.content}],
        }
    for call in message.tool_calls:
        yield _function_call(call)


def _input_items(message: ChatMessage) -> Iterator[JsonObject]:
    match message.role:
        case "system":
            return
        case "user":
            yield _user_message(message)
        case "assistant":
            yield from _assistant_items(message)
        case "tool":
            yield {
                "type": "function_call_output",
                "call_id": message.tool_call_id or "",
                "output": message.content or "",
            }


def _function(tool: ToolSpec) -> JsonObject:
    return {
        "type": "function",
        "name": tool.name,
        "description": tool.description,
        "parameters": tool.parameters_schema,
        # Without it, the API tries a strict schema, which refuses optional arguments.
        "strict": False,
    }


def responses_body(model: str, request: CompletionRequest) -> JsonObject:
    """The request as the plan accepts it: no sampling option, no output limit, no system item."""
    instructions = INSTRUCTIONS_SEPARATOR.join(
        message.content
        for message in request.messages
        if message.role == "system" and message.content
    )
    body: JsonObject = {
        "model": model,
        "store": False,
        "stream": True,
        "input": [item for message in request.messages for item in _input_items(message)],
    }
    if instructions:
        body["instructions"] = instructions
    if not request.tools:
        return body
    # The plan refuses a function outside a namespace.
    body["tools"] = [
        {
            "type": "namespace",
            "name": TOOL_NAMESPACE,
            "description": TOOL_NAMESPACE_DESCRIPTION,
            "tools": [_function(tool) for tool in request.tools],
        }
    ]
    if request.tool_choice is not None:
        body["tool_choice"] = request.tool_choice
    return body
