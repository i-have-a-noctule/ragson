import re
from collections.abc import Sequence
from pathlib import PurePath

from rag_sdk.conversion.block_rendering import render_table
from rag_sdk.conversion.schemas import TableData
from rag_sdk.tables.profiling import TOP_VALUE_COUNT
from rag_sdk.tables.schemas import ColumnProfile, ColumnType, TableProfile

TABLES_FOLDER = "tables"
FILE_NAME_WORD_SEPARATORS = re.compile(r"[-_\s]+")
TABLE_CELL_SEPARATOR = "|"
ESCAPED_TABLE_CELL_SEPARATOR = "\\|"
LIST_SEPARATOR = ", "
MORE_VALUES_MARKER = "..."
VALUE_NOUN = "value"
SECTION_SEPARATOR = "\n\n"
MAXIMUM_CELL_CHARACTERS = 80
CUT_CELL_MARKER = "..."
TYPE_WORDS = {
    ColumnType.INTEGER: "number",
    ColumnType.REAL: "number",
    ColumnType.DATE: "date",
    ColumnType.TEXT: "text",
}


def _short_cell(cell: str) -> str:
    if len(cell) <= MAXIMUM_CELL_CHARACTERS:
        return cell
    return f"{cell[:MAXIMUM_CELL_CHARACTERS]}{CUT_CELL_MARKER}"


def _count_phrase(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def _text_values_phrase(column: ColumnProfile, row_count: int) -> str:
    distinct_values = column.distinct_values
    listed_values = LIST_SEPARATOR.join(_short_cell(value) for value in column.top_values)
    if distinct_values <= TOP_VALUE_COUNT:
        return f"{_count_phrase(distinct_values, VALUE_NOUN)}: {listed_values}"
    is_unique_per_row = distinct_values == row_count - column.empty_values
    if is_unique_per_row:
        return f"{distinct_values} distinct values, for example {_short_cell(column.top_values[0])}"
    return f"{distinct_values} values: {listed_values}{LIST_SEPARATOR}{MORE_VALUES_MARKER}"


def _column_line(column: ColumnProfile, row_count: int) -> str:
    type_word = TYPE_WORDS[column.column.type]
    name, label = column.column.name, column.column.label
    named_column = f"{name} ({label})" if label and label != name else name
    prefix = f"- {named_column}: {type_word}"
    if column.distinct_values == 0:
        return f"{prefix}, empty"
    if column.column.type is ColumnType.TEXT:
        return f"{prefix}, {_text_values_phrase(column, row_count)}"
    range_phrase = f"from {column.minimum} to {column.maximum}"
    if column.mean is None:
        return f"{prefix}, {range_phrase}"
    return f"{prefix}, {range_phrase}, mean {column.mean:.2f}"


def _escaped(cells: Sequence[str]) -> tuple[str, ...]:
    return tuple(
        _short_cell(cell).replace(TABLE_CELL_SEPARATOR, ESCAPED_TABLE_CELL_SEPARATOR)
        for cell in cells
    )


def _sample_table(profile: TableProfile) -> str:
    return render_table(
        TableData(
            header=tuple(column.column.name for column in profile.columns),
            rows=tuple(_escaped(row) for row in profile.sample_rows),
        )
    )


def _origin_line(profile: TableProfile) -> str:
    sheet_phrase = f", sheet {profile.sheet}" if profile.sheet else ""
    return f"Table `{profile.table_id}` from {profile.source_file}{sheet_phrase}."


def table_profile_text(profile: TableProfile, *, subject_paragraph: str | None = None) -> str:
    sections = [
        f"{_origin_line(profile)}\n"
        f"{profile.row_count} rows. Each row has {len(profile.columns)} columns.",
        *([subject_paragraph] if subject_paragraph else []),
        "Columns:\n"
        + "\n".join(_column_line(column, profile.row_count) for column in profile.columns),
        f"Sample rows:\n{_sample_table(profile)}",
        f"To get exact numbers, run query_table with table_id `{profile.table_id}`.",
    ]
    return SECTION_SEPARATOR.join(sections)


def table_title(profile: TableProfile) -> str:
    spoken_stem = FILE_NAME_WORD_SEPARATORS.sub(" ", PurePath(profile.source_file).stem).strip()
    file_title = f"{spoken_stem[:1].upper()}{spoken_stem[1:]}" or profile.table_id
    return f"{file_title}: {profile.sheet}" if profile.sheet else file_title
