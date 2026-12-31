import sqlite3
import time
from collections.abc import Callable
from contextlib import closing
from functools import partial
from pathlib import Path
from typing import ClassVar, override

from ragson_sdk.tables.base import TableStore
from ragson_sdk.tables.errors import (
    InvalidTableQueryError,
    ReadOnlyQueryError,
    TableError,
    TableNotFoundError,
    TableQueryTimeoutError,
)
from ragson_sdk.tables.schemas import (
    SqliteTableStoreConfig,
    TableCell,
    TableQueryRequest,
    TableQueryResult,
    TableStoreName,
)
from ragson_sdk.tracing.base import TracingRuntime

READ_ACTIONS = frozenset(
    {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}
)
PROGRESS_HANDLER_INSTRUCTIONS = 10_000
CONTINUE_QUERY = 0
INTERRUPT_QUERY = 1
TABLE_NAMES_QUERY = "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name"
SCHEMA_TABLE_PREFIX = "sqlite_"
READ_ONLY_URI_QUERY = "?mode=ro"
SEVERAL_STATEMENTS_MESSAGE = "one statement at a time"
MAXIMUM_VALUE_BYTES = 1_000_000
MAXIMUM_SQL_CHARACTERS = 100_000
DOUBLE_QUOTED_STRINGS_ALLOWED = False


def _allow_reads_only(action: int, *_: str | None) -> int:
    return sqlite3.SQLITE_OK if action in READ_ACTIONS else sqlite3.SQLITE_DENY


def _allow_reads_of(
    readable: frozenset[str],
    hidden: frozenset[str],
    action: int,
    table_name: str | None,
    column_name: str | None,
    *_: str | None,
) -> int:
    if action != sqlite3.SQLITE_READ or table_name is None:
        return _allow_reads_only(action)
    # With no column, as in count(*), SQLite passes the name that the query wrote, and that can
    # also be the name of a WITH clause.
    name = table_name.lower()
    is_allowed = (
        name in readable
        if column_name
        else name not in hidden and not name.startswith(SCHEMA_TABLE_PREFIX)
    )
    return sqlite3.SQLITE_OK if is_allowed else sqlite3.SQLITE_DENY


def _interrupt_after(deadline: float) -> int:
    return INTERRUPT_QUERY if time.monotonic() > deadline else CONTINUE_QUERY


def _readable_cell(cell: TableCell | bytes) -> TableCell:
    return cell.hex() if isinstance(cell, bytes) else cell


def _read_only_connection(database_path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(
        f"{database_path.resolve().as_uri()}{READ_ONLY_URI_QUERY}", uri=True
    )
    connection.execute("PRAGMA query_only = ON")
    return connection


def _guard_query(connection: sqlite3.Connection, *, timeout_seconds: float) -> None:
    # SQLite reads an unknown "name" as a text value; agents quote column labels, which then
    # sum or compare as text and give a wrong answer with no error.
    connection.setconfig(sqlite3.SQLITE_DBCONFIG_DQS_DML, DOUBLE_QUOTED_STRINGS_ALLOWED)
    connection.set_authorizer(_allow_reads_only)
    connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, MAXIMUM_VALUE_BYTES)
    connection.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, MAXIMUM_SQL_CHARACTERS)
    connection.set_progress_handler(
        partial(_interrupt_after, time.monotonic() + timeout_seconds),
        PROGRESS_HANDLER_INSTRUCTIONS,
    )


def _translated(error: sqlite3.Error, *, timeout_seconds: float) -> TableError:
    is_several_statements = isinstance(error, sqlite3.ProgrammingError) and (
        SEVERAL_STATEMENTS_MESSAGE in str(error)
    )
    if is_several_statements:
        return ReadOnlyQueryError(reason="send exactly one SELECT statement")
    # Errors that CPython raises itself (a failed UTF-8 decode) carry no SQLite error code.
    error_code = getattr(error, "sqlite_errorcode", None)
    if error_code == sqlite3.SQLITE_INTERRUPT:
        return TableQueryTimeoutError(timeout_seconds=timeout_seconds)
    if error_code == sqlite3.SQLITE_AUTH:
        return ReadOnlyQueryError(
            reason="only SELECT statements that read the listed tables are allowed"
        )
    return InvalidTableQueryError(reason=str(error))


class SqliteTableStore(TableStore):
    name: ClassVar[TableStoreName] = TableStoreName.SQLITE

    def __init__(
        self,
        *,
        database_path_of: Callable[[str], Path],
        config: SqliteTableStoreConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._database_path_of = database_path_of
        self._config = config or SqliteTableStoreConfig()

    @override
    def _table_ids(self, knowledge_base_id: str) -> tuple[str, ...]:
        database_path = self._database_path_of(knowledge_base_id)
        if not database_path.is_file():
            return ()
        with closing(_read_only_connection(database_path)) as connection:
            table_names = connection.execute(TABLE_NAMES_QUERY).fetchall()
        return tuple(str(table_name) for (table_name,) in table_names)

    @override
    def _query(self, request: TableQueryRequest) -> TableQueryResult:
        stored_table_ids = self._table_ids(request.knowledge_base_id)
        readable_table_ids = request.readable_table_ids
        if request.table_id not in stored_table_ids:
            raise TableNotFoundError(table_id=request.table_id)
        database_path = self._database_path_of(request.knowledge_base_id)
        timeout_seconds = self._config.timeout_seconds
        with closing(_read_only_connection(database_path)) as connection:
            _guard_query(connection, timeout_seconds=timeout_seconds)
            if readable_table_ids is not None:
                readable = frozenset(readable_table_ids)
                hidden = frozenset(stored_table_ids) - readable
                connection.set_authorizer(partial(_allow_reads_of, readable, hidden))
            try:
                cursor = connection.execute(request.sql)
                fetched_rows = cursor.fetchmany(request.max_rows + 1)
            except sqlite3.Error as error:
                raise _translated(error, timeout_seconds=timeout_seconds) from error
            columns = tuple(str(description[0]) for description in cursor.description or ())
        rows: list[tuple[TableCell, ...]] = [
            tuple(_readable_cell(cell) for cell in row) for row in fetched_rows
        ]
        return TableQueryResult(
            columns=columns,
            rows=tuple(rows[: request.max_rows]),
            truncated=len(rows) > request.max_rows,
        )
