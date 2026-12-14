from collections.abc import Sequence
from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import TableChunkerName, TextSection, TextSplit
from ragson_sdk.conversion.block_rendering import render_block, render_table
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown
from ragson_sdk.conversion.schemas import DocumentBlock, TableData
from ragson_sdk.core.batching import batched
from ragson_sdk.knowledge.schemas import ConceptDoc

ROWS_PER_CHUNK = 40
BLOCK_SEPARATOR = "\n\n"


def _row_sections(table: TableData, heading: str | None) -> list[TextSection]:
    return [
        TextSection(
            heading_path=heading, text=render_table(TableData(header=table.header, rows=rows))
        )
        for rows in batched(table.rows, ROWS_PER_CHUNK)
    ]


def _prose_section(blocks: Sequence[DocumentBlock], heading: str | None) -> list[TextSection]:
    if not blocks:
        return []
    return [TextSection(heading_path=heading, text=BLOCK_SEPARATOR.join(map(render_block, blocks)))]


class TableRowsChunker(LocalChunker):
    """Every table as text: one chunk per window of rows, each with the header row repeated."""

    name = TableChunkerName.TABLE_ROWS

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        sections: list[TextSection] = []
        prose_blocks: list[DocumentBlock] = []
        heading: str | None = None
        for block in blocks_from_markdown(concept.body):
            if block.kind == "heading":
                sections.extend(_prose_section(prose_blocks, heading))
                prose_blocks = []
                heading = block.text
            elif block.table is not None and block.table.rows:
                sections.extend(_prose_section(prose_blocks, heading))
                prose_blocks = []
                sections.extend(_row_sections(block.table, heading))
            else:
                prose_blocks.append(block)
        sections.extend(_prose_section(prose_blocks, heading))
        return TextSplit(sections=tuple(sections))
