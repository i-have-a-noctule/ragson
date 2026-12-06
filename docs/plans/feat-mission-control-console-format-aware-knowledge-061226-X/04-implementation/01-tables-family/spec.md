# Tables family

| | |
|---|---|
| **What changes** | The SDK gets a `tables` family: table models, a profiler, a SQLite writer and a read-only `TableStore`. |
| **Who notices** | Nobody (internal). Modules 02, 05 and 06 use it. |
| **Files** | 8 new · 1 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The SDK has no model for a table outside `conversion.TableData` (a header and string rows). No code stores rows or runs SQL.

**Proposed.** `rag_sdk.tables` owns everything about stored tables. It extracts typed columns, profiles them, writes them to SQLite and answers read-only queries through a `TableStore` port.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/tables/__init__.py` | `NEW` | `+0` | Package marker. |
| `packages/rag-sdk/src/rag_sdk/tables/schemas.py` | `NEW` | `~+120` | `ColumnType`, `TableColumn`, `StoredTable`, `ColumnProfile`, `TableProfile`, `TableQueryRequest`, `TableQueryResult`, `TableStoreName`, `SqliteTableStoreConfig`, `TABLE_RESOURCE_SCHEME`, `table_resource()`, `table_ids_of()`. |
| `packages/rag-sdk/src/rag_sdk/tables/errors.py` | `NEW` | `~+30` | `TableError`, `TableNotFoundError`, `ReadOnlyQueryError`, `TableQueryTimeoutError`. |
| `packages/rag-sdk/src/rag_sdk/tables/base.py` | `NEW` | `~+45` | `TableStore(Component)` with the `@final query` and `table_ids` methods. |
| `packages/rag-sdk/src/rag_sdk/tables/identifiers.py` | `NEW` | `~+25` | `sql_identifier(text)` and `unique_identifier(base, taken)`. |
| `packages/rag-sdk/src/rag_sdk/tables/profiling.py` | `NEW` | `+72` | `infer_column_type`, `typed_table`, `profile_table`. |
| `packages/rag-sdk/src/rag_sdk/tables/writing.py` | `NEW` | `~+50` | `write_tables(database_path, tables)` creates typed SQLite tables. |
| `packages/rag-sdk/src/rag_sdk/tables/stores/sqlite.py` | `NEW` | `+81` | `SqliteTableStore`: read-only connection, authorizer, one statement, row and time caps. |
| `.importlinter` | `EDIT` | `~+1` | Add `rag_sdk.tables` to the sources of `ports-before-integrations`. |

## Steps

### Unit 1 — `feat(tables): add the tables family with a read-only sqlite store`

- [ ] **1. Add the table models.** Create `schemas.py` and `errors.py` with the shapes in `## Contracts`.
    - *Done when* `uv run pyright packages/rag-sdk` passes on the new files.
- [ ] **2. Add the identifier helpers.** `sql_identifier` lowercases, replaces non `[a-z0-9]` runs with `_`, and prefixes `t_` when the result starts with a digit.
    - *Done when* `sql_identifier("Amount USD")` returns `amount_usd`.
- [ ] **3. Add the profiler.** `typed_table` infers one `ColumnType` per column from the string cells. `profile_table` computes the counts, ranges, top values and 5 sample rows.
    - *Done when* the 150-row travel CSV gives `amount_usd` as `REAL` and `date` as `DATE`.
- [ ] **4. Add the writer.** `write_tables` creates one SQLite table per `StoredTable` with typed columns, then inserts the rows in one transaction.
    - *Done when* `sqlite3 tables.sqlite3 ".schema"` shows the typed columns.
- [ ] **5. Add the `TableStore` port and the SQLite store.** Follow the `## Changes` section.
    - *Done when* an `INSERT`, a `PRAGMA` or two statements raise `ReadOnlyQueryError`, and a `SELECT` returns rows.
- [ ] **6. Register the family in `.importlinter`.**
    - *Done when* `uv run lint-imports` passes.

> [!WARNING]
> Never trust the agent SQL. Open the file with `mode=ro`, set `PRAGMA query_only = ON`, install the authorizer and reject more than one statement. The agent writes SQL from untrusted text.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/tables/stores/sqlite.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/tables/stores/sqlite.py
@@ -0,0 +1,81 @@
+import sqlite3
+import time
+from collections.abc import Callable
+from pathlib import Path
+from typing import ClassVar
+
+from typing_extensions import override
+
+from rag_sdk.tables.base import TableStore
+from rag_sdk.tables.errors import ReadOnlyQueryError, TableNotFoundError, TableQueryTimeoutError
+from rag_sdk.tables.schemas import (
+    SqliteTableStoreConfig,
+    TableQueryRequest,
+    TableQueryResult,
+    TableStoreName,
+)
+
+READ_ACTIONS = frozenset({sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION})
+PROGRESS_HANDLER_INSTRUCTIONS = 10_000
+
+
+class SqliteTableStore(TableStore):
+    name: ClassVar[TableStoreName] = TableStoreName.SQLITE
+
+    def __init__(
+        self,
+        *,
+        database_path_of: Callable[[str], Path],
+        config: SqliteTableStoreConfig = SqliteTableStoreConfig(),
+    ) -> None:
+        super().__init__()
+        self._database_path_of = database_path_of
+        self._config = config
+
+    @override
+    def _table_ids(self, knowledge_base_id: str) -> tuple[str, ...]:
+        database_path = self._database_path_of(knowledge_base_id)
+        if not database_path.exists():
+            return ()
+        with self._read_only_connection(database_path) as connection:
+            rows = connection.execute(
+                "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name"
+            ).fetchall()
+        return tuple(row[0] for row in rows)
+
+    @override
+    def _query(self, request: TableQueryRequest) -> TableQueryResult:
+        if request.table_id not in self._table_ids(request.knowledge_base_id):
+            raise TableNotFoundError(table_id=request.table_id)
+        if not sqlite3.complete_statement(request.sql) or ";" in request.sql.strip().rstrip(";"):
+            raise ReadOnlyQueryError(reason="send exactly one SELECT statement")
+        database_path = self._database_path_of(request.knowledge_base_id)
+        with self._read_only_connection(database_path) as connection:
+            connection.set_authorizer(_allow_reads_only)
+            deadline = time.monotonic() + self._config.timeout_seconds
+            connection.set_progress_handler(
+                lambda: int(time.monotonic() > deadline), PROGRESS_HANDLER_INSTRUCTIONS
+            )
+            try:
+                cursor = connection.execute(request.sql)
+                rows = cursor.fetchmany(request.max_rows + 1)
+            except sqlite3.DatabaseError as error:
+                raise _translated(error) from error
+            columns = tuple(description[0] for description in cursor.description or ())
+        return TableQueryResult(
+            columns=columns,
+            rows=tuple(tuple(row) for row in rows[: request.max_rows]),
+            truncated=len(rows) > request.max_rows,
+        )
+
+    def _read_only_connection(self, database_path: Path) -> sqlite3.Connection:
+        connection = sqlite3.connect(f"file:{database_path}?mode=ro", uri=True)
+        connection.execute("PRAGMA query_only = ON")
+        return connection
+
+
+def _allow_reads_only(action: int, *_: str | None) -> int:
+    return sqlite3.SQLITE_OK if action in READ_ACTIONS else sqlite3.SQLITE_DENY
+
+
+def _translated(error: sqlite3.DatabaseError) -> ReadOnlyQueryError | TableQueryTimeoutError: ...
```

> [!DECISION]
> The store stays in the family, not in `integrations/`, because `sqlite3` is in the standard library. A future DuckDB store goes in `integrations/duckdb` and extends the same `TableStore`.

> [!WARNING]
> Close each connection explicitly. `sqlite3.Connection` as a context manager commits or rolls back, but it does not close.

### `packages/rag-sdk/src/rag_sdk/tables/profiling.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/tables/profiling.py
@@ -0,0 +1,72 @@
+from collections import Counter
+from collections.abc import Sequence
+from datetime import date
+
+from rag_sdk.tables.identifiers import sql_identifier, unique_identifier
+from rag_sdk.tables.schemas import (
+    ColumnProfile,
+    ColumnType,
+    StoredTable,
+    TableColumn,
+    TableProfile,
+)
+
+SAMPLE_ROW_COUNT = 5
+TOP_VALUE_COUNT = 6
+
+
+def infer_column_type(cells: Sequence[str]) -> ColumnType:
+    values = [cell for cell in cells if cell.strip()]
+    if values and all(_is_integer(value) for value in values):
+        return ColumnType.INTEGER
+    if values and all(_is_real(value) for value in values):
+        return ColumnType.REAL
+    if values and all(_is_iso_date(value) for value in values):
+        return ColumnType.DATE
+    return ColumnType.TEXT
+
+
+def typed_table(
+    *, table_id: str, source_file: str, sheet: str | None,
+    header: Sequence[str], rows: Sequence[Sequence[str]],
+) -> StoredTable:
+    taken: set[str] = set()
+    columns = []
+    for position, label in enumerate(header):
+        cells = [row[position] if position < len(row) else "" for row in rows]
+        identifier = unique_identifier(sql_identifier(label), taken)
+        columns.append(TableColumn(name=identifier, label=label, type=infer_column_type(cells)))
+    non_empty_rows = tuple(tuple(row) for row in rows if any(cell.strip() for cell in row))
+    return StoredTable(
+        table_id=table_id, source_file=source_file, sheet=sheet,
+        columns=tuple(columns), rows=non_empty_rows,
+    )
+
+
+def profile_table(table: StoredTable) -> TableProfile:
+    return TableProfile(
+        table_id=table.table_id,
+        source_file=table.source_file,
+        sheet=table.sheet,
+        row_count=len(table.rows),
+        columns=tuple(
+            _column_profile(column, [row[position] for row in table.rows])
+            for position, column in enumerate(table.columns)
+        ),
+        sample_rows=table.rows[:SAMPLE_ROW_COUNT],
+    )
+
+
+def _column_profile(column: TableColumn, cells: Sequence[str]) -> ColumnProfile:
+    """Range for numbers and dates; top values for text with few distinct values."""
+    ...
+
+
+def _is_integer(value: str) -> bool: ...
+def _is_real(value: str) -> bool: ...
+def _is_iso_date(value: str) -> bool:
+    try:
+        date.fromisoformat(value.strip())
+    except ValueError:
+        return False
+    return True
```

> [!WARNING]
> Drop the rows where every cell is empty before profiling. The Excel test kept empty rows as rows of empty cells.

## Contracts

```python
TABLE_RESOURCE_SCHEME = "table://"


def table_resource(knowledge_base_id: str, table_id: str) -> str:
    return f"{TABLE_RESOURCE_SCHEME}{knowledge_base_id}/{table_id}"


def table_ids_of(
    resources: Iterable[str],
) -> tuple[str, ...]: ...  # table ids of the table:// resources


class TableStoreName(StrEnum):
    SQLITE = "sqlite"


class ColumnType(StrEnum):
    INTEGER = "integer"
    REAL = "real"
    DATE = "date"  # stored as ISO TEXT
    TEXT = "text"


class TableColumn(FrozenModel):
    name: str  # snake_case SQL identifier
    label: str  # original header text
    type: ColumnType


class StoredTable(FrozenModel):
    table_id: str  # SQL identifier, unique in the knowledge base
    source_file: str  # upload file name, e.g. operations-workbook.xlsx
    sheet: str | None  # None for CSV
    columns: tuple[TableColumn, ...]
    rows: tuple[tuple[str, ...], ...]


class ColumnProfile(FrozenModel):
    column: TableColumn
    distinct_values: int
    empty_values: int
    minimum: str | None = None  # numbers and dates
    maximum: str | None = None
    mean: float | None = None  # numbers only
    top_values: tuple[str, ...] = ()  # text with <= TOP_VALUE_COUNT distinct values


class TableProfile(FrozenModel):
    table_id: str
    source_file: str
    sheet: str | None
    row_count: int
    columns: tuple[ColumnProfile, ...]
    sample_rows: tuple[tuple[str, ...], ...]


class TableQueryRequest(FrozenModel):
    knowledge_base_id: str
    table_id: str
    sql: str
    max_rows: int = Field(default=50, ge=1, le=500)


class TableQueryResult(FrozenModel):
    columns: tuple[str, ...]
    rows: tuple[tuple[str | int | float | None, ...], ...]
    truncated: bool


class SqliteTableStoreConfig(FrozenModel):
    timeout_seconds: float = Field(default=2.0, gt=0, le=30)


class TableStore(Component):
    family: ClassVar[str] = "tables"
    name: ClassVar[TableStoreName]

    @final
    def query(self, request: TableQueryRequest) -> TableQueryResult: ...  # span "tables.query"
    @final
    def table_ids(self, knowledge_base_id: str) -> tuple[str, ...]: ...

    @abstractmethod
    def _query(self, request: TableQueryRequest) -> TableQueryResult: ...
    @abstractmethod
    def _table_ids(self, knowledge_base_id: str) -> tuple[str, ...]: ...


def write_tables(database_path: Path, tables: Sequence[StoredTable]) -> None: ...
```
