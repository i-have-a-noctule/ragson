from collections.abc import Iterable
from enum import StrEnum

from pydantic import Field

from ragson_sdk.conversion.schemas import DocumentBlock
from ragson_sdk.core.schemas import FrozenModel

TABLE_RESOURCE_SCHEME = "table://"
DEFAULT_MAXIMUM_QUERY_ROWS = 50
MAXIMUM_QUERY_ROWS = 500
DEFAULT_QUERY_TIMEOUT_SECONDS = 2.0
MAXIMUM_QUERY_TIMEOUT_SECONDS = 30.0

TableCell = str | int | float | None


class TabularStrategy(StrEnum):
    TABLE_PROFILES = "table_profiles"
    ROWS_AS_TEXT = "rows_as_text"


class TableStoreName(StrEnum):
    SQLITE = "sqlite"


class ColumnType(StrEnum):
    INTEGER = "integer"
    REAL = "real"
    DATE = "date"
    TEXT = "text"


class TableColumn(FrozenModel):
    name: str
    label: str
    type: ColumnType


class StoredTable(FrozenModel):
    table_id: str
    source_file: str
    sheet: str | None
    columns: tuple[TableColumn, ...]
    rows: tuple[tuple[str, ...], ...]


class ColumnProfile(FrozenModel):
    column: TableColumn
    distinct_values: int = Field(ge=0)
    empty_values: int = Field(ge=0)
    minimum: str | None = None
    maximum: str | None = None
    mean: float | None = None
    top_values: tuple[str, ...] = ()


class ParsedTables(FrozenModel):
    tables: tuple[StoredTable, ...]
    prose_blocks: tuple[DocumentBlock, ...]


class TableProfile(FrozenModel):
    table_id: str
    source_file: str
    sheet: str | None
    row_count: int = Field(ge=0)
    columns: tuple[ColumnProfile, ...]
    sample_rows: tuple[tuple[str, ...], ...]


class TableQueryRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    table_id: str = Field(min_length=1)
    sql: str = Field(min_length=1)
    max_rows: int = Field(default=DEFAULT_MAXIMUM_QUERY_ROWS, ge=1, le=MAXIMUM_QUERY_ROWS)
    # The only tables that the SQL may read, also in a join; None allows every table.
    readable_table_ids: tuple[str, ...] | None = None


class TableQueryResult(FrozenModel):
    columns: tuple[str, ...]
    rows: tuple[tuple[TableCell, ...], ...]
    truncated: bool


class SqliteTableStoreConfig(FrozenModel):
    timeout_seconds: float = Field(
        default=DEFAULT_QUERY_TIMEOUT_SECONDS, gt=0, le=MAXIMUM_QUERY_TIMEOUT_SECONDS
    )


def table_resource(knowledge_base_id: str, table_id: str) -> str:
    return f"{TABLE_RESOURCE_SCHEME}{knowledge_base_id}/{table_id}"


def table_ids_of(resources: Iterable[str]) -> tuple[str, ...]:
    return tuple(
        resource.removeprefix(TABLE_RESOURCE_SCHEME).rsplit("/", 1)[-1]
        for resource in resources
        if resource.startswith(TABLE_RESOURCE_SCHEME)
    )
