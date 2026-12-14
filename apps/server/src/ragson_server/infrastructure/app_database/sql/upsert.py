from collections.abc import Sequence

from sqlalchemy import Connection, Dialect, Table
from sqlalchemy.dialects.postgresql import Insert as PostgresqlInsert
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import Insert as SqliteInsert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ragson_sdk.core.schemas import JsonObject

SQLITE_DIALECT = "sqlite"


def dialect_insert(dialect: Dialect, table: Table) -> SqliteInsert | PostgresqlInsert:
    if dialect.name == SQLITE_DIALECT:
        return sqlite_insert(table)
    return postgresql_insert(table)


def upsert_rows(connection: Connection, table: Table, rows: Sequence[JsonObject]) -> None:
    if not rows:
        return
    primary_key_columns = [column.name for column in table.primary_key.columns]
    statement = dialect_insert(connection.dialect, table)
    statement = statement.on_conflict_do_update(
        index_elements=primary_key_columns,
        set_={
            column_name: statement.excluded[column_name]
            for column_name in rows[0]
            if column_name not in primary_key_columns
        },
    )
    connection.execute(statement, list(rows))
