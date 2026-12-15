import json
import re
from collections.abc import Sequence

from ragson_sdk.authoring.slugs import unique_slugs

RESERVED_SLUGS = frozenset({"index", "log"})
MARKDOWN_EXTENSION = ".md"
FRONT_MATTER_FENCE = "---"
WIKIPEDIA_HEADING = re.compile(r"^(=+)\s*(.+?)\s*\1\s*$")


def document_paths(folder: str, titles: Sequence[str]) -> tuple[str, ...]:
    slugs = unique_slugs(titles, reserved=RESERVED_SLUGS)
    return tuple(f"{folder}/{slug}{MARKDOWN_EXTENSION}" for slug in slugs)


def front_matter(
    *,
    title: str,
    tags: Sequence[str],
    source_url: str,
    source_title: str,
    revision_id: int | None = None,
) -> str:
    source_entry = {"resource": source_url, "title": source_title}
    if revision_id is not None:
        source_entry["revision"] = str(revision_id)
    source_fields = ", ".join(f"{key}: {json.dumps(text)}" for key, text in source_entry.items())
    return "\n".join(
        (
            FRONT_MATTER_FENCE,
            "type: reference",
            f"title: {json.dumps(title, ensure_ascii=False)}",
            f"tags: [{', '.join(json.dumps(tag) for tag in tags)}]",
            "status: stable",
            f"sources: [{{{source_fields}}}]",
            FRONT_MATTER_FENCE,
            "",
        )
    )


def wikitext_to_markdown(plain_text: str) -> str:
    return "\n".join(_markdown_line(line) for line in plain_text.splitlines()).strip()


def _markdown_line(line: str) -> str:
    heading = WIKIPEDIA_HEADING.match(line)
    if heading is None:
        return line
    level = len(heading.group(1))
    return f"\n{'#' * level} {heading.group(2)}\n"
