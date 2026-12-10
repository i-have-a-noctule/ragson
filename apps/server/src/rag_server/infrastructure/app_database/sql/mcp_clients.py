from collections.abc import Sequence
from datetime import datetime
from typing import override

from sqlalchemy import Connection, Engine, RowMapping, select
from sqlalchemy.exc import SQLAlchemyError

from rag_sdk.core.schemas import JsonObject
from rag_server.infrastructure.app_database.base import McpClientStore
from rag_server.infrastructure.app_database.schemas import McpClientRecord
from rag_server.infrastructure.app_database.sql.tables import MCP_CLIENTS
from rag_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlMcpClientStore(McpClientStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _record(self, clients: Sequence[McpClientRecord]) -> None:
        if not clients:
            return
        with self._engine.begin() as connection:
            stored = _stored_clients(connection, [client.client_name for client in clients])
            merged = [_merged(client, stored.get(client.client_name)) for client in clients]
            upsert_rows(connection, MCP_CLIENTS, [_row_of(client) for client in merged])

    @override
    def _list_all(self) -> Sequence[McpClientRecord]:
        with self._engine.connect() as connection:
            rows = connection.execute(select(MCP_CLIENTS)).mappings().all()
        return [_record_of(row) for row in rows]


def _stored_clients(connection: Connection, client_names: list[str]) -> dict[str, McpClientRecord]:
    statement = select(MCP_CLIENTS).where(MCP_CLIENTS.c.client_name.in_(client_names))
    rows = connection.execute(statement).mappings().all()
    return {record.client_name: record for record in map(_record_of, rows)}


def _merged(reported: McpClientRecord, stored: McpClientRecord | None) -> McpClientRecord:
    if stored is None:
        return reported
    reported_is_newer = reported.last_seen_at >= stored.last_seen_at
    return McpClientRecord(
        client_name=reported.client_name,
        client_version=reported.client_version if reported_is_newer else stored.client_version,
        first_seen_at=min(reported.first_seen_at, stored.first_seen_at),
        last_seen_at=max(reported.last_seen_at, stored.last_seen_at),
    )


def _row_of(client: McpClientRecord) -> JsonObject:
    return {
        "client_name": client.client_name,
        "client_version": client.client_version,
        "first_seen_at": client.first_seen_at.isoformat(),
        "last_seen_at": client.last_seen_at.isoformat(),
    }


def _record_of(row: RowMapping) -> McpClientRecord:
    return McpClientRecord(
        client_name=row["client_name"],
        client_version=row["client_version"],
        first_seen_at=datetime.fromisoformat(row["first_seen_at"]),
        last_seen_at=datetime.fromisoformat(row["last_seen_at"]),
    )
