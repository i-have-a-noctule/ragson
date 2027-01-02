"""Reads the `resource` of a metadata file without a YAML parse of each file.

Every listing and every search by file needs this one field of every file of a knowledge base.
"""

import os
import re
from typing import Final

import frontmatter

RESOURCE_FIELD: Final = "resource"
# Long enough for the front matter of a generated metadata file, so one read is enough.
FIRST_READ_BYTES: Final = 4096
LATER_READ_BYTES: Final = 1024 * 1024
FENCE: Final = b"---"
FRONT_MATTER_START: Final = b"---\n"
FRONT_MATTER_END = re.compile(rb"^-{3,}[ \t]*\r?$", re.MULTILINE)
RESOURCE_NAME: Final = RESOURCE_FIELD.encode()
TOP_LEVEL_RESOURCE_KEY = re.compile(r"^[\"']?resource[\"']?\s*:", re.MULTILINE)
# A value on its own line that YAML reads as the same text: it starts with a letter and holds a
# dot, so it is no number, date, null or boolean, and the next line does not continue it.
ONE_LINE_RESOURCE = re.compile(
    r"^resource:[ ]+(?:\"([^\"\\\n]+)\"|'([^'\n]+)'|([^\W\d_][\w ()/-]*(?:\.[\w()/-]+)+))"
    r"[ ]*$(?!\n[ \t])",
    re.MULTILINE,
)
QUOTES: Final = ('"', "'")


def read_resource(path: str) -> str | None:
    descriptor = os.open(path, os.O_RDONLY)
    try:
        raw = os.read(descriptor, FIRST_READ_BYTES)
        # An original that the user uploaded has no front matter, and it can be long.
        if raw.strip() and not raw.lstrip().startswith(FENCE):
            return None
        header = _front_matter(raw)
        if header is None:
            raw = b"".join([raw, *iter(lambda: os.read(descriptor, LATER_READ_BYTES), b"")])
            header = _front_matter(raw)
    finally:
        os.close(descriptor)
    if RESOURCE_NAME not in (raw if header is None else header):
        return None
    if header is not None:
        resource = _one_line_resource(header.decode("utf-8", errors="replace"))
        if resource is not None:
            return resource
    parsed = frontmatter.loads(raw.decode("utf-8", errors="replace"))
    resource = parsed.metadata.get(RESOURCE_FIELD)
    return resource if isinstance(resource, str) else None


def _front_matter(raw: bytes) -> bytes | None:
    if not raw.startswith(FRONT_MATTER_START):
        return None
    end = FRONT_MATTER_END.search(raw, len(FRONT_MATTER_START))
    return None if end is None else raw[len(FRONT_MATTER_START) : end.start()]


def _one_line_resource(front_matter: str) -> str | None:
    """None when only YAML can tell: two keys, another style, or a quote that is still open."""
    found = ONE_LINE_RESOURCE.search(front_matter)
    if found is None or len(TOP_LEVEL_RESOURCE_KEY.findall(front_matter)) > 1:
        return None
    before = front_matter[: found.start()]
    if any(before.count(quote) % 2 for quote in QUOTES):
        return None
    return found[1] or found[2] or found[3]
