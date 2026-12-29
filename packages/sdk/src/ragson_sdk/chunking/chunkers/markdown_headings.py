from collections.abc import Sequence
from dataclasses import dataclass
from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import (
    ChunkerName,
    MarkdownHeadingsChunking,
    TextSection,
    TextSplit,
)
from ragson_sdk.chunking.text_splitting import HEADING_LINE_PATTERN, HEADING_PATH_SEPARATOR
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime


class MarkdownHeadingChunker(LocalChunker):
    name = ChunkerName.MARKDOWN_HEADINGS

    def __init__(
        self, *, config: MarkdownHeadingsChunking, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        sections = _split_on_headings(concept.body)
        return TextSplit(
            sections=tuple(_merge_tiny_sections(sections, self._config.min_section_characters))
        )


@dataclass(frozen=True)
class HeadedSection:
    heading_path: str | None
    # Its own heading, after each parent heading that has no text of its own.
    heading_lines: str
    text: str


def _split_on_headings(body: str) -> list[HeadedSection]:
    sections: list[HeadedSection] = []
    open_headings: list[tuple[int, str]] = []
    heading_lines = ""
    current_lines: list[str] = []
    for line in body.splitlines(keepends=True):
        heading_match = HEADING_LINE_PATTERN.match(line)
        if not heading_match:
            current_lines.append(line)
            continue
        level = len(heading_match.group("hashes"))
        text = "".join(current_lines)
        is_empty_parent = not text.strip() and bool(open_headings) and level > open_headings[-1][0]
        if not is_empty_parent:
            sections.append(_headed_section(open_headings, heading_lines, text))
            heading_lines = ""
        open_headings = [
            *((open_level, heading) for open_level, heading in open_headings if open_level < level),
            (level, heading_match.group("heading_text").strip()),
        ]
        heading_lines += line
        current_lines = []
    sections.append(_headed_section(open_headings, heading_lines, "".join(current_lines)))
    return [section for section in sections if section.heading_lines or section.text.strip()]


def _headed_section(
    open_headings: Sequence[tuple[int, str]], heading_lines: str, text: str
) -> HeadedSection:
    heading_path = HEADING_PATH_SEPARATOR.join(heading for _, heading in open_headings)
    return HeadedSection(heading_path=heading_path or None, heading_lines=heading_lines, text=text)


def _merge_tiny_sections(
    sections: Sequence[HeadedSection], min_section_characters: int
) -> list[TextSection]:
    merged_sections: list[TextSection] = []
    for section in sections:
        text = section.text.strip()
        is_tiny = not text or len(text) < min_section_characters
        if merged_sections and is_tiny:
            previous_section = merged_sections[-1]
            merged_sections[-1] = previous_section.model_copy(
                update={"text": f"{previous_section.text}\n{section.heading_lines}{section.text}"}
            )
        else:
            merged_sections.append(
                TextSection(
                    heading_path=section.heading_path,
                    text=section.text if text else section.heading_lines,
                )
            )
    return merged_sections
