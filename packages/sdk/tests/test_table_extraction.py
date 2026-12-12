from ragson_sdk.conversion.formats import format_family_of
from ragson_sdk.conversion.schemas import (
    DocumentFormat,
    FormatFamily,
)
from ragson_sdk.tables.extraction import asset_table_identifier, tables_of_parse
from ragson_sdk.tables.profile_text import table_profile_text
from ragson_sdk.tables.profiling import profile_table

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


def column_names(markdown: str) -> list[str]:
    return [column.name for column in tables_of_parse(markdown, "scores.csv").tables[0].columns]


def test_spreadsheets_and_csv_files_are_tabular():
    assert format_family_of(DocumentFormat.XLSX) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.CSV) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.PPTX) is FormatFamily.PROSE


def test_each_sheet_becomes_one_table_and_notes_stay_prose():
    parsed = tables_of_parse(WORKBOOK, "ops/operations-workbook.xlsx")
    file_id = asset_table_identifier("ops/operations-workbook.xlsx")
    assert file_id.startswith("ops_operations_workbook_xlsx_")
    assert [table.table_id for table in parsed.tables] == [
        f"{file_id}__expenses",
        f"{file_id}__headcount",
    ]
    prose = " ".join(block.text for block in parsed.prose_blocks)
    assert "notes about the workbook" in prose
    assert "Headcount" not in prose


def test_a_csv_table_takes_the_id_of_its_path_and_numbers_a_second_table():
    parsed = tables_of_parse(f"{TRAVEL_CSV}\n{TRAVEL_CSV}", "travel-expenses-2026.csv")
    file_id = asset_table_identifier("travel-expenses-2026.csv")
    assert [table.table_id for table in parsed.tables] == [file_id, f"{file_id}_2"]
    assert parsed.tables[0].sheet is None
    assert parsed.prose_blocks == ()


def test_paths_that_read_the_same_keep_different_table_ids():
    assert asset_table_identifier("sales 2024.csv") != asset_table_identifier("sales-2024.csv")
    assert asset_table_identifier("q/x.csv") != asset_table_identifier("q_x.csv")


def test_the_profile_text_names_every_column_and_the_table_id():
    (table,) = tables_of_parse(TRAVEL_CSV, "travel-expenses-2026.csv").tables
    text = table_profile_text(profile_table(table))
    for column in ("expense_id", "date", "employee", "amount_usd", "status"):
        assert f"- {column} (" in text
    assert "- amount_usd (Amount USD): number, from 12.40 to 1899.55, mean 774.68" in text
    assert "- status (Status): text, 2 values: Approved, Pending" in text
    assert f"query_table with table_id `{table.table_id}`" in text


def test_an_empty_header_takes_the_first_row_of_labels():
    assert column_names(DUPLICATE_COLUMNS_CSV) == ["name", "score", "score_2"]
    assert column_names(LONG_ROW_CSV) == ["item", "qty", "price", "column", "column_2"]
    long_rows = tables_of_parse(LONG_ROW_CSV, "parts.csv").tables[0]
    assert long_rows.rows[1] == ("nut", "20", "0.10", "SPILL-1", "SPILL-2")


def test_a_first_row_of_numbers_is_not_promoted_to_a_header():
    assert tables_of_parse(NUMBERS_ONLY_CSV, "grid.csv").tables == ()


def test_unlabelled_columns_show_only_their_name_in_the_profile():
    (table,) = tables_of_parse(LONG_ROW_CSV, "parts.csv").tables
    text = table_profile_text(profile_table(table))
    assert "- column: text, 1 value: SPILL-1" in text
    assert "()" not in text
