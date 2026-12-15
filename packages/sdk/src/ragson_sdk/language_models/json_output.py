import json

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.errors import JsonOutputParseError

MARKDOWN_CODE_FENCE = "```"
JSON_MARKDOWN_CODE_FENCE = "```json"


def _strip_fences_and_slice(raw_text: str | None, opening: str, closing: str) -> str:
    if not raw_text:
        raise JsonOutputParseError("model returned no JSON output")
    without_fences = (
        raw_text.strip()
        .removeprefix(JSON_MARKDOWN_CODE_FENCE)
        .removeprefix(MARKDOWN_CODE_FENCE)
        .removesuffix(MARKDOWN_CODE_FENCE)
    )
    start = without_fences.find(opening)
    end = without_fences.rfind(closing)
    if start == -1 or end <= start:
        raise JsonOutputParseError("model output contained no JSON array")
    return without_fences[start : end + 1]


def parse_json_values(raw_text: str | None) -> list[JsonValue]:
    """The values of a JSON array, which can be empty."""
    sliced_text = _strip_fences_and_slice(raw_text, "[", "]")
    try:
        parsed_json: JsonValue = json.loads(sliced_text)
    except json.JSONDecodeError as error:
        raise JsonOutputParseError("model output was not valid JSON") from error
    if not isinstance(parsed_json, list):
        raise JsonOutputParseError("model output was not a JSON array")
    return parsed_json


def parse_json_array(raw_text: str | None) -> list[JsonObject]:
    decoded_entries = parse_json_values(raw_text)
    object_entries = [entry for entry in decoded_entries if isinstance(entry, dict)]
    if not object_entries:
        raise JsonOutputParseError("model output contained no JSON objects")
    return object_entries


def parse_json_string_array(raw_text: str | None) -> list[str]:
    decoded_entries = parse_json_values(raw_text)
    strings = [entry for entry in decoded_entries if isinstance(entry, str) and entry.strip()]
    if not strings:
        raise JsonOutputParseError("model output contained no strings")
    return strings
