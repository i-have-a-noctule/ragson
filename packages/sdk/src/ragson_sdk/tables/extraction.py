import posixpath
import re
from collections.abc import Sequence
from hashlib import sha256

from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown
from ragson_sdk.conversion.schemas import (
    DocumentBlock,
    DocumentFormat,
    TableData,
)
from ragson_sdk.tables.identifiers import IDENTIFIER_SEPARATOR, sql_identifier, unique_identifier
from ragson_sdk.tables.profiling import infer_column_type, typed_table
from ragson_sdk.tables.schemas import ColumnType, ParsedTables, StoredTable

MINIMUM_NAMED_COLUMNS = 2
SHEET_SEPARATOR = "__"
FALLBACK_TABLE_IDENTIFIER = "table"
FALLBACK_SHEET_IDENTIFIER = "sheet"
FORMATS_WITHOUT_SHEETS = frozenset({DocumentFormat.CSV})
ASSET_DIGEST_CHARACTERS = 6
TEXT_ENCODING = "utf-8"


def _is_label(cell: str) -> bool:
    return infer_column_type([cell]) is ColumnType.TEXT


def _with_label_header(table: TableData) -> TableData:
    # The converter leaves the header empty when it cannot tell the header from the data (two
    # columns with one name, a row longer than the header); a first row of labels is the header.
    has_empty_header = not any(label.strip() for label in table.header)
    if not has_empty_header or not table.rows:
        return table
    first_row, *data_rows = table.rows
    labels = [cell for cell in first_row if cell.strip()]
    is_label_row = len(labels) >= MINIMUM_NAMED_COLUMNS and all(_is_label(cell) for cell in labels)
    if not is_label_row:
        return table
    return TableData(header=first_row, rows=tuple(data_rows))


def _is_storable(table: TableData | None) -> bool:
    if table is None or not table.rows:
        return False
    named_columns = [label for label in table.header if label.strip()]
    return len(named_columns) >= MINIMUM_NAMED_COLUMNS


def asset_table_identifier(asset_path: str) -> str:
    """Readable from the path, and unique in the knowledge base by a hash of the exact path.

    Two paths can read the same (`sales 2024.csv`, `sales-2024.csv`), so the hash keeps them apart.
    """
    readable = sql_identifier(asset_path, fallback=FALLBACK_TABLE_IDENTIFIER)
    path_digest = sha256(asset_path.encode(TEXT_ENCODING)).hexdigest()[:ASSET_DIGEST_CHARACTERS]
    return f"{readable}{IDENTIFIER_SEPARATOR}{path_digest}"


def is_table_of_asset(table_id: str, asset_path: str) -> bool:
    """A file gives one table, one for each sheet, or numbered ones when its sheets repeat."""
    file_identifier = asset_table_identifier(asset_path)
    numbered_table = re.fullmatch(
        rf"{re.escape(file_identifier)}{IDENTIFIER_SEPARATOR}\d+", table_id
    )
    return (
        table_id == file_identifier
        or table_id.startswith(f"{file_identifier}{SHEET_SEPARATOR}")
        or numbered_table is not None
    )


def _table_id(file_identifier: str, sheet: str | None, taken_ids: set[str]) -> str:
    if sheet is None:
        return unique_identifier(file_identifier, taken_ids)
    sheet_identifier = sql_identifier(sheet, fallback=FALLBACK_SHEET_IDENTIFIER)
    return unique_identifier(f"{file_identifier}{SHEET_SEPARATOR}{sheet_identifier}", taken_ids)


def _split_tables(
    blocks: Sequence[DocumentBlock],
    *,
    file_identifier: str,
    source_file: str,
    has_sheets: bool,
    taken_ids: set[str],
) -> tuple[list[StoredTable], list[DocumentBlock]]:
    tables: list[StoredTable] = []
    remainder_blocks: list[DocumentBlock] = []
    pending_heading: DocumentBlock | None = None
    for block in blocks:
        if block.kind == "heading":
            pending_heading = block
            continue
        table = _with_label_header(block.table) if block.table is not None else None
        if table is not None and _is_storable(table):
            sheet = pending_heading.text if has_sheets and pending_heading else None
            tables.append(
                typed_table(
                    table_id=_table_id(file_identifier, sheet, taken_ids),
                    source_file=source_file,
                    sheet=sheet,
                    header=table.header,
                    rows=table.rows,
                )
            )
            continue
        if pending_heading is not None:
            remainder_blocks.append(pending_heading)
            pending_heading = None
        remainder_blocks.append(block)
    return tables, remainder_blocks


def _has_prose(blocks: Sequence[DocumentBlock]) -> bool:
    return any(block.kind != "heading" for block in blocks)


def tables_of_parse(parse: str, asset_path: str) -> ParsedTables:
    """The tables of the parse of one spreadsheet asset, with ids unique in its knowledge base."""
    tables, remainder_blocks = _split_tables(
        blocks_from_markdown(parse),
        file_identifier=asset_table_identifier(asset_path),
        source_file=posixpath.basename(asset_path),
        has_sheets=detect_document_format(asset_path) not in FORMATS_WITHOUT_SHEETS,
        taken_ids=set(),
    )
    prose_blocks = tuple(remainder_blocks) if _has_prose(remainder_blocks) else ()
    return ParsedTables(tables=tuple(tables), prose_blocks=prose_blocks)
