from collections.abc import Sequence

from ragson_sdk.chunks.building import text_content_hash
from ragson_sdk.chunks.schemas import (
    AgentToolName,
    ChunkSignals,
    ConceptAttributes,
    RetrievedChunk,
)
from ragson_sdk.tables.schemas import TableCell, TableQueryResult

SYNTHETIC_CHUNK_SCORE = 1.0
SYNTHETIC_CHUNK_ORDINAL = 0
TABLE_DELIMITER_CELL = "---"
EMPTY_CELL = ""
NO_ROWS = "no rows"


def cut_text(text: str, max_characters: int) -> str:
    """The text a tool returns, cut to the limit with a notice that says so."""
    if len(text) <= max_characters:
        return text
    return f"{text[:max_characters]}\n\n(cut at {max_characters} characters)"


def count_that_fit(outputs: Sequence[str], max_characters: int) -> int:
    """How many output lines fit the limit; the first one always shows."""
    length = 0
    for position, output in enumerate(outputs):
        length += len(output) + 1
        if position and length > max_characters:
            return position
    return len(outputs)


def synthetic_chunk(
    *,
    chunk_id: str,
    knowledge_base_id: str,
    concept_path: str,
    text: str,
    found_by: AgentToolName,
    concept: ConceptAttributes | None = None,
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id=knowledge_base_id,
        concept_path=concept_path,
        ordinal=SYNTHETIC_CHUNK_ORDINAL,
        text=text,
        content_hash=text_content_hash(text),
        concept=concept or ConceptAttributes(),
        score=SYNTHETIC_CHUNK_SCORE,
        signals=ChunkSignals(found_by=found_by),
    )


def _cell_text(cell: TableCell) -> str:
    return EMPTY_CELL if cell is None else str(cell).replace("|", "\\|")


def _markdown_row(cells: Sequence[str]) -> str:
    return f"| {' | '.join(cells)} |"


def markdown_rows(query_result: TableQueryResult) -> str:
    if not query_result.rows:
        return NO_ROWS
    lines = [
        _markdown_row(query_result.columns),
        _markdown_row([TABLE_DELIMITER_CELL] * len(query_result.columns)),
        *(_markdown_row([_cell_text(cell) for cell in row]) for row in query_result.rows),
    ]
    if query_result.truncated:
        lines.append(f"(only the first {len(query_result.rows)} rows are shown)")
    return "\n".join(lines)
