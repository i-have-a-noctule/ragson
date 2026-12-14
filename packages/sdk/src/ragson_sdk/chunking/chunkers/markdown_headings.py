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


def _split_on_headings(body: str) -> list[TextSection]:
    sections: list[TextSection] = []
    heading_stack: list[str] = []
    current_heading_path: str | None = None
    current_lines: list[str] = []
    for line in body.splitlines(keepends=True):
        heading_match = HEADING_LINE_PATTERN.match(line)
        if not heading_match:
            current_lines.append(line)
            continue
        sections.append(TextSection(heading_path=current_heading_path, text="".join(current_lines)))
        level = len(heading_match.group("hashes"))
        heading_stack = [*heading_stack[: level - 1], heading_match.group("heading_text").strip()]
        current_heading_path = HEADING_PATH_SEPARATOR.join(heading_stack)
        current_lines = []
    sections.append(TextSection(heading_path=current_heading_path, text="".join(current_lines)))
    return sections


def _merge_tiny_sections(
    sections: list[TextSection], min_section_characters: int
) -> list[TextSection]:
    merged_sections: list[TextSection] = []
    for section in sections:
        is_preamble_or_tiny = len(section.text.strip()) < min_section_characters
        if merged_sections and is_preamble_or_tiny:
            previous_section = merged_sections[-1]
            merged_sections[-1] = TextSection(
                heading_path=previous_section.heading_path,
                text=f"{previous_section.text}\n{section.text}",
            )
        else:
            merged_sections.append(section)
    return merged_sections
