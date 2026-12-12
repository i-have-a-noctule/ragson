import re
import unicodedata

NON_IDENTIFIER_CHARACTERS = re.compile(r"[^a-z0-9]+")
IDENTIFIER_SEPARATOR = "_"
SAFE_IDENTIFIER_PREFIX = "t_"
SQLITE_RESERVED_PREFIX = "sqlite_"
DEFAULT_FALLBACK_IDENTIFIER = "column"
FIRST_DUPLICATE_NUMBER = 2


def _ascii_folded(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return decomposed.encode("ascii", "ignore").decode("ascii")


def sql_identifier(text: str, *, fallback: str = DEFAULT_FALLBACK_IDENTIFIER) -> str:
    identifier = NON_IDENTIFIER_CHARACTERS.sub(
        IDENTIFIER_SEPARATOR, _ascii_folded(text).lower()
    ).strip(IDENTIFIER_SEPARATOR)
    if not identifier:
        return fallback
    needs_prefix = identifier[0].isdigit() or identifier.startswith(SQLITE_RESERVED_PREFIX)
    if needs_prefix:
        return f"{SAFE_IDENTIFIER_PREFIX}{identifier}"
    return identifier


def unique_identifier(base: str, taken: set[str]) -> str:
    identifier = base
    duplicate_number = FIRST_DUPLICATE_NUMBER
    while identifier in taken:
        identifier = f"{base}{IDENTIFIER_SEPARATOR}{duplicate_number}"
        duplicate_number += 1
    taken.add(identifier)
    return identifier
