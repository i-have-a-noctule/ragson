import sqlite3
from collections.abc import Mapping, Sequence
from contextlib import closing
from pathlib import Path

from ragson_sdk.tables.errors import TableWriteError
from ragson_sdk.tables.schemas import ColumnType, StoredTable, TableCell, TableColumn

SQLITE_COLUMN_TYPES: Mapping[ColumnType, str] = {
    ColumnType.INTEGER: "INTEGER",
    ColumnType.REAL: "REAL",
    ColumnType.DATE: "TEXT",
    ColumnType.TEXT: "TEXT",
}


def quoted_identifier(identifier: str) -> str:
    escaped = identifier.replace('"', '""')
    return f'"{escaped}"'


def _stored_cell(cell: str, column: TableColumn) -> TableCell:
    if not cell:
        return None
    if column.type is ColumnType.INTEGER:
        return int(cell)
    if column.type is ColumnType.REAL:
        return float(cell)
    return cell


def _create_statement(table: StoredTable) -> str:
    column_definitions = ", ".join(
        f"{quoted_identifier(column.name)} {SQLITE_COLUMN_TYPES[column.type]}"
        for column in table.columns
    )
    return f"CREATE TABLE {quoted_identifier(table.table_id)} ({column_definitions})"


def _insert_statement(table: StoredTable) -> str:
    placeholders = ", ".join("?" for _ in table.columns)
    return f"INSERT INTO {quoted_identifier(table.table_id)} VALUES ({placeholders})"


def _stored_rows(table: StoredTable) -> list[tuple[TableCell, ...]]:
    return [
        tuple(_stored_cell(cell, column) for cell, column in zip(row, table.columns, strict=True))
        for row in table.rows
    ]


def write_tables(database_path: Path, tables: Sequence[StoredTable]) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        for table in tables:
            try:
                connection.execute(_create_statement(table))
                connection.executemany(_insert_statement(table), _stored_rows(table))
            except sqlite3.Error as error:
                raise TableWriteError(table_id=table.table_id, reason=str(error)) from error
