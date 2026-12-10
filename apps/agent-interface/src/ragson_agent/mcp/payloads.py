from urllib.parse import quote

from pydantic import JsonValue


def items_of(rows: JsonValue) -> list[JsonValue]:
    return rows if isinstance(rows, list) else []


def segment(identifier: str) -> str:
    return quote(identifier, safe="")
