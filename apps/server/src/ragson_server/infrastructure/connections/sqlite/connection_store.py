import json
import sqlite3
from collections.abc import AsyncGenerator, Sequence
from contextlib import asynccontextmanager, closing
from datetime import UTC, datetime
from importlib.resources import files
from pathlib import Path
from typing import override

import aiosqlite
from pydantic import TypeAdapter, ValidationError

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_server.infrastructure.connections.base import ConnectionStore
from ragson_server.infrastructure.connections.errors import ConnectionStoreError
from ragson_server.infrastructure.connections.legacy_migration import (
    migrate_legacy_connection_tables,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionDefault,
    ConnectionDomain,
    ConnectionState,
    ConnectionStatus,
    StoredConnection,
)
from ragson_server.infrastructure.sqlite_files import (
    prepare_private_database_file,
    restrict_database_permissions,
)
from ragson_server.logging_config import get_logger

SCHEMA_SQL = (
    files("ragson_server.infrastructure.connections")
    .joinpath("schema.sql")
    .read_text(encoding="utf-8")
)
CONNECT_TIMEOUT_SECONDS = 10.0
ENABLE_WRITE_AHEAD_LOGGING = "PRAGMA journal_mode=WAL"
CONNECTION_COLUMNS = (
    "connection_id",
    "connection_domain",
    "connection_type",
    "display_name",
    "enabled_capabilities",
    "settings",
    "secret_hints",
    "encrypted_secrets",
    "created_at",
    "updated_at",
)
STATUS_COLUMNS = ("connection_id", "state", "checked_at", "checks")
CONNECTION_COLUMN_LIST = ", ".join(CONNECTION_COLUMNS)
STATUS_COLUMN_LIST = ", ".join(STATUS_COLUMNS)

connection_checks_adapter = TypeAdapter(tuple[ConnectionCheck, ...])
string_list_adapter = TypeAdapter(tuple[str, ...])
string_mapping_adapter = TypeAdapter(dict[str, str])

logger = get_logger(__name__)

SqliteValue = str | int | float | bytes | None
SqlParameters = dict[str, SqliteValue]


def _connection_from_row(row: sqlite3.Row) -> StoredConnection:
    return StoredConnection(
        connection_id=row["connection_id"],
        connection_domain=ConnectionDomain(row["connection_domain"]),
        connection_type=row["connection_type"],
        display_name=row["display_name"],
        enabled_capabilities=string_list_adapter.validate_json(row["enabled_capabilities"]),
        settings=string_mapping_adapter.validate_json(row["settings"]),
        secret_hints=string_mapping_adapter.validate_json(row["secret_hints"]),
        encrypted_secrets=row["encrypted_secrets"],
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )


def _connection_row(connection: StoredConnection) -> SqlParameters:
    return {
        "connection_id": connection.connection_id,
        "connection_domain": connection.connection_domain.value,
        "connection_type": connection.connection_type,
        "display_name": connection.display_name,
        "enabled_capabilities": json.dumps(sorted(connection.enabled_capabilities)),
        "settings": json.dumps(connection.settings, sort_keys=True),
        "secret_hints": json.dumps(connection.secret_hints, sort_keys=True),
        "encrypted_secrets": connection.encrypted_secrets,
        "created_at": connection.created_at.isoformat(),
        "updated_at": connection.updated_at.isoformat(),
    }


def _status_from_row(row: sqlite3.Row) -> ConnectionStatus:
    try:
        checks = connection_checks_adapter.validate_json(row["checks"])
    except ValidationError as error:
        logger.warning(
            "connection_status_unreadable", connection_id=row["connection_id"], error=str(error)
        )
        return ConnectionStatus(state=ConnectionState.UNVERIFIED)
    return ConnectionStatus(
        state=ConnectionState(row["state"]),
        checked_at=datetime.fromisoformat(row["checked_at"]) if row["checked_at"] else None,
        checks=checks,
    )


class SQLiteConnectionStore(ConnectionStore):
    def __init__(self, *, database_path: Path) -> None:
        self._database_path = database_path

    @override
    async def _prepare(self) -> None:
        await run_blocking(BlockingPool.SYNC_STORE, self._create_and_migrate)

    def _create_and_migrate(self) -> None:
        try:
            prepare_private_database_file(self._database_path)
            with closing(self._connect_to_migrate()) as connection, connection:
                connection.execute(ENABLE_WRITE_AHEAD_LOGGING)
                connection.executescript(SCHEMA_SQL)
            with closing(self._connect_to_migrate()) as connection:
                migration_report = migrate_legacy_connection_tables(connection)
            if migration_report is not None:
                logger.info("legacy_connection_tables_migrated", **migration_report.model_dump())
            restrict_database_permissions(self._database_path)
        except (OSError, sqlite3.Error) as error:
            raise ConnectionStoreError(operation="open", cause=str(error)) from error

    @override
    async def _list_connections(self, domain: ConnectionDomain) -> Sequence[StoredConnection]:
        rows = await self._fetch_all(
            f"SELECT {CONNECTION_COLUMN_LIST} FROM connections "
            "WHERE connection_domain = :domain ORDER BY display_name",
            {"domain": domain.value},
        )
        return [_connection_from_row(row) for row in rows]

    @override
    async def _get_connection(
        self, domain: ConnectionDomain, connection_id: str
    ) -> StoredConnection | None:
        rows = await self._fetch_all(
            f"SELECT {CONNECTION_COLUMN_LIST} FROM connections "
            "WHERE connection_domain = :domain AND connection_id = :connection_id",
            {"domain": domain.value, "connection_id": connection_id},
        )
        return _connection_from_row(rows[0]) if rows else None

    @override
    async def _insert_connection(self, connection: StoredConnection) -> None:
        placeholders = ", ".join(f":{column}" for column in CONNECTION_COLUMNS)
        await self._execute(
            [
                (
                    f"INSERT INTO connections ({CONNECTION_COLUMN_LIST}) VALUES ({placeholders})",
                    _connection_row(connection),
                )
            ]
        )

    @override
    async def _update_connection(self, connection: StoredConnection) -> None:
        assignments = ", ".join(
            f"{column} = :{column}" for column in CONNECTION_COLUMNS if column != "connection_id"
        )
        await self._execute(
            [
                (
                    f"UPDATE connections SET {assignments} WHERE connection_id = :connection_id",
                    _connection_row(connection),
                )
            ]
        )

    @override
    async def _delete_connection(self, domain: ConnectionDomain, connection_id: str) -> None:
        parameters: SqlParameters = {"domain": domain.value, "connection_id": connection_id}
        await self._execute(
            [
                (
                    "DELETE FROM connection_defaults "
                    "WHERE connection_domain = :domain AND connection_id = :connection_id",
                    parameters,
                ),
                (
                    "DELETE FROM connection_statuses "
                    "WHERE connection_domain = :domain AND connection_id = :connection_id",
                    parameters,
                ),
                (
                    "DELETE FROM connections "
                    "WHERE connection_domain = :domain AND connection_id = :connection_id",
                    parameters,
                ),
            ]
        )

    @override
    async def _replace_encrypted_secrets(
        self, connection_id: str, encrypted_secrets: bytes
    ) -> None:
        await self._execute(
            [
                (
                    "UPDATE connections SET encrypted_secrets = :encrypted_secrets "
                    "WHERE connection_id = :connection_id",
                    {"connection_id": connection_id, "encrypted_secrets": encrypted_secrets},
                )
            ]
        )

    @override
    async def _get_status(self, connection_id: str) -> ConnectionStatus | None:
        rows = await self._fetch_all(
            f"SELECT {STATUS_COLUMN_LIST} FROM connection_statuses "
            "WHERE connection_id = :connection_id",
            {"connection_id": connection_id},
        )
        return _status_from_row(rows[0]) if rows else None

    @override
    async def _list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]:
        rows = await self._fetch_all(
            f"SELECT {STATUS_COLUMN_LIST} FROM connection_statuses "
            "WHERE connection_domain = :domain",
            {"domain": domain.value},
        )
        return {row["connection_id"]: _status_from_row(row) for row in rows}

    @override
    async def _save_status(
        self, domain: ConnectionDomain, connection_id: str, status: ConnectionStatus
    ) -> None:
        await self._execute(
            [
                (
                    "INSERT OR REPLACE INTO connection_statuses "
                    "(connection_id, connection_domain, state, checked_at, checks) "
                    "VALUES (:connection_id, :domain, :state, :checked_at, :checks)",
                    {
                        "connection_id": connection_id,
                        "domain": domain.value,
                        "state": status.state.value,
                        "checked_at": status.checked_at.isoformat() if status.checked_at else None,
                        "checks": connection_checks_adapter.dump_json(status.checks).decode(),
                    },
                )
            ]
        )

    @override
    async def _list_defaults(self, domain: ConnectionDomain) -> Sequence[ConnectionDefault]:
        rows = await self._fetch_all(
            "SELECT slot, connection_id, model FROM connection_defaults "
            "WHERE connection_domain = :domain",
            {"domain": domain.value},
        )
        return [
            ConnectionDefault(
                slot=row["slot"], connection_id=row["connection_id"], model=row["model"]
            )
            for row in rows
        ]

    @override
    async def _save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None:
        await self._execute(
            [
                (
                    "INSERT OR REPLACE INTO connection_defaults "
                    "(connection_domain, slot, connection_id, model, updated_at) "
                    "VALUES (:domain, :slot, :connection_id, :model, :updated_at)",
                    {
                        "domain": domain.value,
                        "slot": default.slot,
                        "connection_id": default.connection_id,
                        "model": default.model,
                        "updated_at": datetime.now(UTC).isoformat(),
                    },
                )
            ]
        )

    @override
    async def _clear_default(self, domain: ConnectionDomain, slot: str) -> None:
        await self._execute(
            [
                (
                    "DELETE FROM connection_defaults "
                    "WHERE connection_domain = :domain AND slot = :slot",
                    {"domain": domain.value, "slot": slot},
                )
            ]
        )

    def _connect_to_migrate(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self._database_path, timeout=CONNECT_TIMEOUT_SECONDS)
        connection.row_factory = sqlite3.Row
        return connection

    @asynccontextmanager
    async def _connection(self) -> AsyncGenerator[aiosqlite.Connection]:
        async with aiosqlite.connect(
            self._database_path, timeout=CONNECT_TIMEOUT_SECONDS
        ) as connection:
            connection.row_factory = sqlite3.Row
            yield connection

    async def _fetch_all(self, query: str, parameters: SqlParameters) -> list[sqlite3.Row]:
        try:
            async with self._connection() as connection:
                return list(await connection.execute_fetchall(query, parameters))
        except sqlite3.Error as error:
            raise ConnectionStoreError(operation="read", cause=str(error)) from error

    async def _execute(self, statements: list[tuple[str, SqlParameters]]) -> None:
        try:
            async with self._connection() as connection:
                for statement, parameters in statements:
                    await connection.execute(statement, parameters)
                await connection.commit()
        except sqlite3.Error as error:
            raise ConnectionStoreError(operation="write", cause=str(error)) from error
