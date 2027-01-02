from collections.abc import Iterable, Sequence

import httpx
from pydantic import ValidationError

from ragson_sdk.integrations.chatgpt_plan.failures import failure_of
from ragson_sdk.integrations.chatgpt_plan.schemas import (
    CollectedResponse,
    ErrorDetail,
    OutputItem,
    StreamedResponse,
    StreamEvent,
)
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import ToolCall
from ragson_sdk.language_models.tool_arguments import parsed_tool_arguments

DATA_PREFIX = "data:"
END_OF_STREAM = "[DONE]"
OUTPUT_LIMIT_REASON = "max_output_tokens"


def _event_of(line: str) -> StreamEvent | None:
    if not line.startswith(DATA_PREFIX):
        return None
    data = line.removeprefix(DATA_PREFIX).strip()
    if not data or data == END_OF_STREAM:
        return None
    try:
        return StreamEvent.model_validate_json(data)
    except ValidationError as error:
        raise LanguageModelRequestError("the ChatGPT subscription stream is unreadable") from error


def _text_of(items: Iterable[OutputItem]) -> str | None:
    texts = [
        content.text or content.refusal or ""
        for item in items
        if item.type == "message"
        for content in item.content or ()
    ]
    return "".join(texts) or None


def _incomplete_reason(response: StreamedResponse) -> str:
    reason = response.incomplete_details.reason if response.incomplete_details else None
    return "length" if reason == OUTPUT_LIMIT_REASON else reason or "incomplete"


def _collected(
    items: Sequence[OutputItem], response: StreamedResponse, *, is_complete: bool
) -> CollectedResponse:
    # A cut answer can end inside the arguments of a call, so its calls never reach a tool.
    tool_calls = tuple(
        ToolCall(
            call_id=item.call_id,
            name=item.name,
            arguments=parsed_tool_arguments(item.arguments, tool_name=item.name),
        )
        for item in items
        if item.type == "function_call" and is_complete
    )
    complete_reason = "tool_calls" if tool_calls else "stop"
    return CollectedResponse(
        text=_text_of(items),
        tool_calls=tool_calls,
        finish_reason=complete_reason if is_complete else _incomplete_reason(response),
        usage=response.usage,
    )


async def collected_response(
    response: httpx.Response, *, secrets: Sequence[str]
) -> CollectedResponse:
    """The whole stream as one result. Only its last event says that the answer is whole."""
    items: list[OutputItem] = []
    async for line in response.aiter_lines():
        event = _event_of(line)
        if event is None:
            continue
        streamed = event.response or StreamedResponse()
        match event.type:
            case "response.output_item.done" if event.item is not None:
                items.append(event.item)
            case "response.completed" | "response.incomplete":
                return _collected(items, streamed, is_complete=event.type == "response.completed")
            case "response.failed":
                raise failure_of(streamed.error or ErrorDetail()).as_error(secrets=secrets)
            case "error":
                raise failure_of(
                    ErrorDetail(code=event.code, message=event.message, param=event.param)
                ).as_error(secrets=secrets)
            case _:
                continue
    raise LanguageModelRequestError(
        "the ChatGPT subscription stream ended before the answer was whole"
    )
