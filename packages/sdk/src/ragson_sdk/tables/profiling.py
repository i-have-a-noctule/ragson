import re
from collections import Counter
from collections.abc import Sequence
from datetime import datetime

from ragson_sdk.tables.identifiers import sql_identifier, unique_identifier
from ragson_sdk.tables.schemas import (
    ColumnProfile,
    ColumnType,
    StoredTable,
    TableColumn,
    TableProfile,
)

SAMPLE_ROW_COUNT = 5
TOP_VALUE_COUNT = 6
MEAN_DECIMALS = 2
EMPTY_CELL = ""
INTEGER_PATTERN = re.compile(r"[+-]?(0|[1-9]\d*)")
REAL_PATTERN = re.compile(r"[+-]?((0|[1-9]\d*)(\.\d*)?|\.\d+)([eE][+-]?\d+)?")
ISO_DATE_PREFIX_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}")
NUMERIC_COLUMN_TYPES = frozenset({ColumnType.INTEGER, ColumnType.REAL})
SMALLEST_STORED_INTEGER = -(2**63)
LARGEST_STORED_INTEGER = 2**63 - 1


def _is_integer(cell: str) -> bool:
    return INTEGER_PATTERN.fullmatch(cell) is not None


def _fits_stored_integer(cell: str) -> bool:
    return SMALLEST_STORED_INTEGER <= int(cell) <= LARGEST_STORED_INTEGER


def _is_real(cell: str) -> bool:
    return REAL_PATTERN.fullmatch(cell) is not None


def _is_iso_date(cell: str) -> bool:
    if ISO_DATE_PREFIX_PATTERN.match(cell) is None:
        return False
    try:
        datetime.fromisoformat(cell)
    except ValueError:
        return False
    return True


def _filled_cells(cells: Sequence[str]) -> list[str]:
    return [cell.strip() for cell in cells if cell.strip()]


def infer_column_type(cells: Sequence[str]) -> ColumnType:
    filled_cells = _filled_cells(cells)
    if not filled_cells:
        return ColumnType.TEXT
    if all(_is_integer(cell) for cell in filled_cells):
        # Integers past 64 bits are identifiers; as REAL they would lose digits.
        fits_stored_integer = all(_fits_stored_integer(cell) for cell in filled_cells)
        return ColumnType.INTEGER if fits_stored_integer else ColumnType.TEXT
    if all(_is_real(cell) for cell in filled_cells):
        return ColumnType.REAL
    if all(_is_iso_date(cell) for cell in filled_cells):
        return ColumnType.DATE
    return ColumnType.TEXT


def _rectangular_row(row: Sequence[str], width: int) -> tuple[str, ...]:
    cells = [cell.strip() for cell in row[:width]]
    return (*cells, *([EMPTY_CELL] * (width - len(cells))))


def typed_table(
    *,
    table_id: str,
    source_file: str,
    sheet: str | None,
    header: Sequence[str],
    rows: Sequence[Sequence[str]],
) -> StoredTable:
    filled_rows = tuple(
        _rectangular_row(row, len(header)) for row in rows if any(cell.strip() for cell in row)
    )
    taken_names: set[str] = set()
    columns = tuple(
        TableColumn(
            name=unique_identifier(sql_identifier(label), taken_names),
            label=label.strip(),
            type=infer_column_type([row[position] for row in filled_rows]),
        )
        for position, label in enumerate(header)
    )
    return StoredTable(
        table_id=table_id, source_file=source_file, sheet=sheet, columns=columns, rows=filled_rows
    )


def profile_table(table: StoredTable) -> TableProfile:
    return TableProfile(
        table_id=table.table_id,
        source_file=table.source_file,
        sheet=table.sheet,
        row_count=len(table.rows),
        columns=tuple(
            _column_profile(column, [row[position] for row in table.rows])
            for position, column in enumerate(table.columns)
        ),
        sample_rows=table.rows[:SAMPLE_ROW_COUNT],
    )


def _column_profile(column: TableColumn, cells: Sequence[str]) -> ColumnProfile:
    filled_cells = _filled_cells(cells)
    counts = ColumnProfile(
        column=column,
        distinct_values=len(set(filled_cells)),
        empty_values=len(cells) - len(filled_cells),
    )
    if not filled_cells:
        return counts
    if column.type in NUMERIC_COLUMN_TYPES:
        numbers = [float(cell) for cell in filled_cells]
        return counts.model_copy(
            update={
                "minimum": min(filled_cells, key=float),
                "maximum": max(filled_cells, key=float),
                "mean": round(sum(numbers) / len(numbers), MEAN_DECIMALS),
            }
        )
    if column.type is ColumnType.DATE:
        return counts.model_copy(
            update={"minimum": min(filled_cells), "maximum": max(filled_cells)}
        )
    most_common = Counter(filled_cells).most_common(TOP_VALUE_COUNT)
    return counts.model_copy(update={"top_values": tuple(cell for cell, _ in most_common)})
