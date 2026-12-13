from collections.abc import Sequence
from datetime import UTC, datetime
from typing import override

from sqlalchemy import RowMapping, case, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import McpClientStore
from ragson_server.infrastructure.app_database.schemas import McpClientRecord
from ragson_server.infrastructure.app_database.sql.tables import MCP_CLIENTS
from ragson_server.infrastructure.app_database.sql.upsert import dialect_insert

TIMESTAMP_PRECISION = "microseconds"


class SqlMcpClientStore(McpClientStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _record(self, clients: Sequence[McpClientRecord]) -> None:
        """Merges inside the conflict clause, so two concurrent reads never move a call back."""
        if not clients:
            return
        async with self._engine.begin() as connection:
            statement = dialect_insert(connection.dialect, MCP_CLIENTS)
            reported = statement.excluded
            stored = MCP_CLIENTS.c
            reported_is_newer = reported.last_seen_at >= stored.last_seen_at
            statement = statement.on_conflict_do_update(
                index_elements=[stored.client_name],
                set_={
                    "first_seen_at": case(
                        (reported.first_seen_at < stored.first_seen_at, reported.first_seen_at),
                        else_=stored.first_seen_at,
                    ),
                    "last_seen_at": case(
                        (reported_is_newer, reported.last_seen_at), else_=stored.last_seen_at
                    ),
                    "client_version": case(
                        (reported_is_newer, reported.client_version), else_=stored.client_version
                    ),
                },
            )
            await connection.execute(statement, [_row_of(client) for client in clients])

    @override
    async def _list_all(self) -> Sequence[McpClientRecord]:
        async with self._engine.connect() as connection:
            rows = (await connection.execute(select(MCP_CLIENTS))).mappings().all()
        return [_record_of(row) for row in rows]


def _sortable_timestamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec=TIMESTAMP_PRECISION)


def _row_of(client: McpClientRecord) -> JsonObject:
    return {
        "client_name": client.client_name,
        "client_version": client.client_version,
        "first_seen_at": _sortable_timestamp(client.first_seen_at),
        "last_seen_at": _sortable_timestamp(client.last_seen_at),
    }


def _record_of(row: RowMapping) -> McpClientRecord:
    return McpClientRecord(
        client_name=row["client_name"],
        client_version=row["client_version"],
        first_seen_at=datetime.fromisoformat(row["first_seen_at"]),
        last_seen_at=datetime.fromisoformat(row["last_seen_at"]),
    )
