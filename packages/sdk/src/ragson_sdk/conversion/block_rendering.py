from collections.abc import Sequence

from ragson_sdk.conversion.schemas import DocumentBlock, TableData

BLOCK_SEPARATOR = "\n\n"
TABLE_DELIMITER_CELL = "---"


def _table_row(cells: Sequence[str]) -> str:
    return f"| {' | '.join(cells)} |"


def render_table(table: TableData) -> str:
    delimiter_row = _table_row([TABLE_DELIMITER_CELL] * len(table.header))
    body_rows = [_table_row(row) for row in table.rows]
    return "\n".join([_table_row(table.header), delimiter_row, *body_rows])


def render_block(block: DocumentBlock) -> str:
    if block.kind == "heading" and block.level is not None:
        return f"{'#' * block.level} {block.text}"
    return block.text


def render_blocks(blocks: Sequence[DocumentBlock]) -> str:
    return BLOCK_SEPARATOR.join(render_block(block) for block in blocks)
