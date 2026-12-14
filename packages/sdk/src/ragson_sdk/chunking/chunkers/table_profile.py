from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import TableChunkerName, TextSection, TextSplit
from ragson_sdk.conversion.block_rendering import render_blocks
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tables.extraction import tables_of_parse
from ragson_sdk.tables.profile_text import table_profile_text
from ragson_sdk.tables.profiling import profile_table

PARAGRAPH_SEPARATOR = "\n\n"


def _subject_paragraph(concept: ConceptDoc) -> str | None:
    if not concept.summary:
        return None
    first_paragraph = concept.summary.split(PARAGRAPH_SEPARATOR, 1)[0].strip()
    return first_paragraph or None


class TableProfileChunker(LocalChunker):
    """One profile chunk per table of a spreadsheet parse; the agent queries the rows in SQL."""

    name = TableChunkerName.TABLE_PROFILE

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        if concept.asset_path is None:
            return TextSplit(sections=(TextSection(text=concept.body),))
        parsed = tables_of_parse(concept.body, concept.asset_path)
        if not parsed.tables:
            return TextSplit(sections=(TextSection(text=concept.body),))
        subject_paragraph = _subject_paragraph(concept)
        profile_sections = [
            TextSection(
                heading_path=table.sheet,
                text=table_profile_text(profile_table(table), subject_paragraph=subject_paragraph),
            )
            for table in parsed.tables
        ]
        prose_sections = (
            [TextSection(text=render_blocks(parsed.prose_blocks))] if parsed.prose_blocks else []
        )
        return TextSplit(sections=(*profile_sections, *prose_sections))
