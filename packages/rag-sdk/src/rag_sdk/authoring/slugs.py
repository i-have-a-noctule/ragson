import re
import unicodedata
from collections.abc import Sequence, Set

DEFAULT_SLUG_MAX_LENGTH = 60
EMPTY_SLUG = "untitled"
SLUG_SEPARATOR = "-"
NON_SLUG_CHARACTERS = re.compile(r"[^a-z0-9]+")
FIRST_DUPLICATE_SUFFIX = 2


def slugify(text: str, *, max_length: int = DEFAULT_SLUG_MAX_LENGTH) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = NON_SLUG_CHARACTERS.sub(SLUG_SEPARATOR, ascii_text.lower()).strip(SLUG_SEPARATOR)
    if len(slug) > max_length:
        slug = slug[:max_length].rsplit(SLUG_SEPARATOR, 1)[0] or slug[:max_length]
    return slug.strip(SLUG_SEPARATOR) or EMPTY_SLUG


def unique_slugs(names: Sequence[str], *, reserved: Set[str] = frozenset()) -> tuple[str, ...]:
    taken: set[str] = set(reserved)
    slugs: list[str] = []
    for name in names:
        base_slug = slugify(name)
        candidate = base_slug
        suffix = FIRST_DUPLICATE_SUFFIX
        while candidate in taken:
            candidate = f"{base_slug}{SLUG_SEPARATOR}{suffix}"
            suffix += 1
        taken.add(candidate)
        slugs.append(candidate)
    return tuple(slugs)
