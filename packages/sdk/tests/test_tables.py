import sqlite3

import pytest

from ragson_sdk.tables.errors import (
    InvalidTableQueryError,
    ReadOnlyQueryError,
    TableNotFoundError,
    TableWriteError,
)
from ragson_sdk.tables.identifiers import sql_identifier, unique_identifier
from ragson_sdk.tables.profiling import infer_column_type, profile_table, typed_table
from ragson_sdk.tables.schemas import ColumnType, TableQueryRequest, table_ids_of, table_resource
from ragson_sdk.tables.stores.sqlite import SqliteTableStore
from ragson_sdk.tables.writing import write_tables

KNOWLEDGE_BASE_ID = "travel"
HEADER = ("Expense ID", "Date", "Amount USD", "Status", "Zip")
ROWS = (
    ("EXP-1", "2026-01-05", "12.40", "Approved", "02139"),
    ("EXP-2", "2026-03-14", "412.10", "Approved", "10001"),
    ("", "", "", "", ""),
    ("EXP-3", "2026-10-31", "100", "Rejected"),
)


def _table():
    return typed_table(
        table_id="travel_expenses",
        source_file="travel-expenses.csv",
        sheet=None,
        header=HEADER,
        rows=ROWS,
    )


@pytest.fixture
def store(tmp_path):
    write_tables(tmp_path / "tables.sqlite3", [_table()])
    return SqliteTableStore(database_path_of=lambda _: tmp_path / "tables.sqlite3")


def _query(store, sql, max_rows=50):
    return store.query(
        TableQueryRequest(
            knowledge_base_id=KNOWLEDGE_BASE_ID,
            table_id="travel_expenses",
            sql=sql,
            max_rows=max_rows,
        )
    )


def test_sql_identifier_spells_labels_as_snake_case():
    assert sql_identifier("Amount USD") == "amount_usd"
    assert sql_identifier("2026 budget") == "t_2026_budget"
    assert sql_identifier("Año") == "ano"
    assert sql_identifier("  ") == "column"
    assert sql_identifier("SQLite Export") == "t_sqlite_export"


def test_unique_identifier_numbers_repeated_names():
    taken: set[str] = set()
    assert [unique_identifier("total", taken) for _ in range(3)] == ["total", "total_2", "total_3"]


def test_infer_column_type_keeps_leading_zero_codes_as_text():
    assert infer_column_type(["1", "-2", ""]) is ColumnType.INTEGER
    assert infer_column_type(["1", "2.5"]) is ColumnType.REAL
    assert infer_column_type(["2026-01-05", "2026-01-06 10:00:00"]) is ColumnType.DATE
    assert infer_column_type(["02139", "10001"]) is ColumnType.TEXT
    assert infer_column_type(["1e3", "2.5"]) is ColumnType.REAL


def test_infer_column_type_keeps_integers_past_64_bits_as_text():
    assert infer_column_type(["123456789012345678901234", "7"]) is ColumnType.TEXT
    assert infer_column_type([str(2**63 - 1), str(-(2**63))]) is ColumnType.INTEGER


def test_typed_table_drops_empty_rows_and_pads_short_rows():
    table = _table()
    assert [column.name for column in table.columns] == [
        "expense_id",
        "date",
        "amount_usd",
        "status",
        "zip",
    ]
    assert [column.type for column in table.columns][1:3] == [ColumnType.DATE, ColumnType.REAL]
    assert len(table.rows) == 3
    assert table.rows[-1] == ("EXP-3", "2026-10-31", "100", "Rejected", "")


def test_profile_table_reports_ranges_and_top_values():
    profile = profile_table(_table())
    columns = {column.column.name: column for column in profile.columns}
    assert profile.row_count == 3
    assert (columns["amount_usd"].minimum, columns["amount_usd"].maximum) == ("12.40", "412.10")
    assert columns["amount_usd"].mean == 174.83
    assert columns["date"].maximum == "2026-10-31"
    assert columns["status"].top_values == ("Approved", "Rejected")
    assert columns["zip"].empty_values == 1


def test_write_tables_creates_typed_columns(tmp_path):
    database_path = tmp_path / "tables.sqlite3"
    write_tables(database_path, [_table()])
    with sqlite3.connect(database_path) as connection:
        column_types = {
            name: declared_type
            for _, name, declared_type, *_ in connection.execute(
                "PRAGMA table_info(travel_expenses)"
            )
        }
    assert column_types["amount_usd"] == "REAL"
    assert column_types["date"] == "TEXT"


def test_store_answers_a_select(store):
    query_result = _query(
        store, "SELECT SUM(amount_usd) FROM travel_expenses WHERE status = 'Approved'"
    )
    assert query_result.rows == ((424.5,),)
    assert store.table_ids(KNOWLEDGE_BASE_ID) == ("travel_expenses",)


def test_store_truncates_to_the_row_cap(store):
    query_result = _query(store, "SELECT expense_id FROM travel_expenses", max_rows=2)
    assert len(query_result.rows) == 2
    assert query_result.truncated


@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO travel_expenses (expense_id) VALUES ('x')",
        "DELETE FROM travel_expenses",
        "PRAGMA table_info(travel_expenses)",
        "SELECT 1; DROP TABLE travel_expenses",
        "ATTACH DATABASE 'other.sqlite3' AS other",
    ],
)
def test_store_refuses_everything_but_reads(store, sql):
    with pytest.raises(ReadOnlyQueryError):
        _query(store, sql)
    assert _query(store, "SELECT COUNT(*) FROM travel_expenses").rows == ((3,),)


def test_store_reports_sql_errors_and_unknown_tables(store, tmp_path):
    with pytest.raises(InvalidTableQueryError):
        _query(store, "SELECT missing_column FROM travel_expenses")
    with pytest.raises(TableNotFoundError):
        store.query(
            TableQueryRequest(knowledge_base_id=KNOWLEDGE_BASE_ID, table_id="other", sql="SELECT 1")
        )
    empty_store = SqliteTableStore(database_path_of=lambda _: tmp_path / "missing.sqlite3")
    assert empty_store.table_ids(KNOWLEDGE_BASE_ID) == ()


def test_store_refuses_a_double_quoted_name_that_is_not_a_column(store):
    with pytest.raises(InvalidTableQueryError, match="no such column"):
        _query(store, 'SELECT SUM("Amount USD") FROM travel_expenses')
    total = _query(store, 'SELECT SUM("amount_usd") AS "total" FROM travel_expenses')
    assert total.columns == ("total",)
    assert total.rows == ((524.5,),)


def test_table_resource_round_trips_the_table_id():
    resources = [table_resource(KNOWLEDGE_BASE_ID, "travel_expenses"), "upload://travel/a.csv"]
    assert table_ids_of(resources) == ("travel_expenses",)


def test_write_tables_names_the_table_it_could_not_store(tmp_path):
    database_path = tmp_path / "tables.sqlite3"
    write_tables(database_path, [_table()])
    with pytest.raises(TableWriteError, match="travel_expenses"):
        write_tables(database_path, [_table()])
