import hashlib
from pathlib import Path

from rag_sdk.conversion.formats import format_family_of
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    FormatFamily,
    SourceDocument,
)
from rag_sdk.tables.extraction import extract_tables
from rag_sdk.tables.profile_text import table_profile_text
from rag_sdk.tables.profiling import profile_table

TRAVEL_CSV = """| Expense ID | Date | Employee | Amount USD | Status |
| --- | --- | --- | --- | --- |
| EXP-1001 | 2026-03-14 | Mira Chen | 412.10 | Approved |
| EXP-1002 | 2026-04-02 | Tomas Berg | 12.40 | Pending |
| EXP-1003 | 2026-10-31 | Mira Chen | 1899.55 | Approved |
"""
WORKBOOK = """## Expenses

| Expense ID | Amount USD |
| --- | --- |
| EXP-1 | 12.4 |

## Notes

|  |
| --- |
| These are notes about the workbook. |

## Headcount

| Team | People |
| --- | --- |
| Ops | 4 |
"""
DUPLICATE_COLUMNS_CSV = """|  |  |  |
| --- | --- | --- |
| Name | Score | Score |
| Ada | 9 | 7 |
| Grace | 8 | 10 |
"""
LONG_ROW_CSV = """|  |  |  |  |  |
| --- | --- | --- | --- | --- |
| Item | Qty | Price |  |  |
| bolt | 10 | 0.25 |  |  |
| nut | 20 | 0.10 | SPILL-1 | SPILL-2 |
"""
NUMBERS_ONLY_CSV = """|  |  |
| --- | --- |
| 1 | 2 |
| 3 | 4 |
"""


def converted(file_name: str, document_format: DocumentFormat, markdown: str) -> ConversionResult:
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(
        document=SourceDocument(
            file_name=file_name,
            path=Path(file_name),
            format=document_format,
            sha256=hashlib.sha256(markdown.encode()).hexdigest(),
            size_bytes=len(markdown),
        ),
        status=ConversionStatus.CONVERTED,
        converter=DocumentConverterName.ANYDOC,
        title=first_heading_title(blocks),
        blocks=blocks,
        markdown=markdown,
    )


def column_names(markdown: str) -> list[str]:
    extraction = extract_tables(converted("scores.csv", DocumentFormat.CSV, markdown), set())
    return [column.name for column in extraction.tables[0].columns]


def test_spreadsheets_and_csv_files_are_tabular():
    assert format_family_of(DocumentFormat.XLSX) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.CSV) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.PPTX) is FormatFamily.PROSE


def test_each_sheet_becomes_one_table_and_notes_stay_prose():
    extraction = extract_tables(
        converted("operations-workbook.xlsx", DocumentFormat.XLSX, WORKBOOK), set()
    )
    assert [table.table_id for table in extraction.tables] == [
        "operations_workbook__expenses",
        "operations_workbook__headcount",
    ]
    assert extraction.prose_remainder is not None
    assert "notes about the workbook" in extraction.prose_remainder.markdown
    assert "Headcount" not in extraction.prose_remainder.markdown


def test_a_csv_table_keeps_the_file_stem_as_its_id():
    taken_ids = {"travel_expenses_2026"}
    extraction = extract_tables(
        converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV), taken_ids
    )
    assert extraction.tables[0].table_id == "travel_expenses_2026_2"
    assert extraction.tables[0].sheet is None
    assert extraction.prose_remainder is None


def test_the_profile_text_names_every_column_and_the_table_id():
    (table,) = extract_tables(
        converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV), set()
    ).tables
    text = table_profile_text(profile_table(table))
    for column in ("expense_id", "date", "employee", "amount_usd", "status"):
        assert f"- {column} (" in text
    assert "- amount_usd (Amount USD): number, from 12.40 to 1899.55, mean 774.68" in text
    assert "- status (Status): text, 2 values: Approved, Pending" in text
    assert "query_table with table_id `travel_expenses_2026`" in text


def test_an_empty_header_takes_the_first_row_of_labels():
    assert column_names(DUPLICATE_COLUMNS_CSV) == ["name", "score", "score_2"]
    assert column_names(LONG_ROW_CSV) == ["item", "qty", "price", "column", "column_2"]
    long_rows = extract_tables(
        converted("parts.csv", DocumentFormat.CSV, LONG_ROW_CSV), set()
    ).tables[0]
    assert long_rows.rows[1] == ("nut", "20", "0.10", "SPILL-1", "SPILL-2")


def test_a_first_row_of_numbers_is_not_promoted_to_a_header():
    extraction = extract_tables(converted("grid.csv", DocumentFormat.CSV, NUMBERS_ONLY_CSV), set())
    assert extraction.tables == ()


def test_unlabelled_columns_show_only_their_name_in_the_profile():
    (table,) = extract_tables(
        converted("parts.csv", DocumentFormat.CSV, LONG_ROW_CSV), set()
    ).tables
    text = table_profile_text(profile_table(table))
    assert "- column: text, 1 value: SPILL-1" in text
    assert "()" not in text
