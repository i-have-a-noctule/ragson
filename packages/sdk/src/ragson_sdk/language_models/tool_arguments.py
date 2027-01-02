import json

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.errors import MalformedToolArgumentsError


def parsed_tool_arguments(raw_arguments: str | None, *, tool_name: str) -> JsonObject:
    """The arguments that a model wrote as JSON text; no text at all means no arguments."""
    if raw_arguments is None or not raw_arguments.strip():
        return {}
    try:
        arguments: JsonValue = json.loads(raw_arguments)
    except json.JSONDecodeError as error:
        raise MalformedToolArgumentsError(tool_name=tool_name) from error
    if not isinstance(arguments, dict):
        raise MalformedToolArgumentsError(tool_name=tool_name)
    return arguments
