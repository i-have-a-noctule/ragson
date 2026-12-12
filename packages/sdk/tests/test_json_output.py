import pytest

from ragson_sdk.language_models.errors import JsonOutputParseError
from ragson_sdk.language_models.json_output import parse_json_array, parse_json_string_array


def test_parses_bare_and_code_fenced_arrays():
    assert parse_json_array('[{"id": "a"}, {"id": "b"}]') == [{"id": "a"}, {"id": "b"}]
    assert parse_json_string_array('```json\n["uno", "dos"]\n```') == ["uno", "dos"]


def test_rejects_unusable_llm_output():
    rejections = [
        (parse_json_array, "sorry, I cannot answer in JSON"),
        (parse_json_array, None),
        (parse_json_array, '{"id": "a"}'),
        (parse_json_array, "[1, 2, 3]"),
        (parse_json_array, "[{,}]"),
        (parse_json_string_array, '["  ", ""]'),
    ]

    for parse, raw in rejections:
        with pytest.raises(JsonOutputParseError):
            parse(raw)
