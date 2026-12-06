from pathlib import PurePath

from rag_sdk.authoring.block_rendering import render_blocks
from rag_sdk.authoring.schemas import TableExtraction
from rag_sdk.conversion.schemas import (
    ConversionResult,
    ConversionStatus,
    DocumentBlock,
    DocumentFormat,
    TableData,
)
from rag_sdk.tables.identifiers import sql_identifier, unique_identifier
from rag_sdk.tables.profiling import infer_column_type, typed_table
from rag_sdk.tables.schemas import ColumnType, StoredTable

MINIMUM_NAMED_COLUMNS = 2
SHEET_SEPARATOR = "__"
FALLBACK_TABLE_IDENTIFIER = "table"
FALLBACK_SHEET_IDENTIFIER = "sheet"
FORMATS_WITHOUT_SHEETS = frozenset({DocumentFormat.CSV})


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


def file_table_identifier(file_name: str) -> str:
    return sql_identifier(PurePath(file_name).stem, fallback=FALLBACK_TABLE_IDENTIFIER)


def _table_id(file_name: str, sheet: str | None, taken_ids: set[str]) -> str:
    file_identifier = file_table_identifier(file_name)
    if sheet is None:
        return unique_identifier(file_identifier, taken_ids)
    sheet_identifier = sql_identifier(sheet, fallback=FALLBACK_SHEET_IDENTIFIER)
    return unique_identifier(f"{file_identifier}{SHEET_SEPARATOR}{sheet_identifier}", taken_ids)


def _prose_remainder(
    conversion: ConversionResult, remainder_blocks: list[DocumentBlock]
) -> ConversionResult | None:
    has_prose = any(block.kind != "heading" for block in remainder_blocks)
    if not has_prose:
        return None
    return conversion.model_copy(
        update={"blocks": tuple(remainder_blocks), "markdown": render_blocks(remainder_blocks)}
    )


def extract_tables(conversion: ConversionResult, taken_ids: set[str]) -> TableExtraction:
    if conversion.status is not ConversionStatus.CONVERTED:
        return TableExtraction(tables=(), prose_remainder=conversion)
    has_sheets = conversion.document.format not in FORMATS_WITHOUT_SHEETS
    tables: list[StoredTable] = []
    remainder_blocks: list[DocumentBlock] = []
    pending_heading: DocumentBlock | None = None
    for block in conversion.blocks:
        if block.kind == "heading":
            pending_heading = block
            continue
        table = _with_label_header(block.table) if block.table is not None else None
        if table is not None and _is_storable(table):
            sheet = pending_heading.text if has_sheets and pending_heading else None
            tables.append(
                typed_table(
                    table_id=_table_id(conversion.document.file_name, sheet, taken_ids),
                    source_file=conversion.document.file_name,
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
    if not tables:
        return TableExtraction(tables=(), prose_remainder=conversion)
    return TableExtraction(
        tables=tuple(tables), prose_remainder=_prose_remainder(conversion, remainder_blocks)
    )
