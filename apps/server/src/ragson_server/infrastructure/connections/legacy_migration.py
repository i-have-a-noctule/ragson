import sqlite3
from datetime import UTC, datetime

from pydantic import JsonValue, TypeAdapter

from ragson_server.infrastructure.catalogs.infrastructure_catalog import INFRASTRUCTURE_CATALOG
from ragson_server.infrastructure.catalogs.schemas import InfrastructureType
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionDomain,
    ConnectionState,
    LegacyMigrationReport,
)

LEGACY_TABLES = (
    "provider_connections",
    "provider_connection_status",
    "provider_role_defaults",
    "infrastructure_connections",
    "infrastructure_connection_status",
    "infrastructure_kind_defaults",
)
CONNECTION_ID_TYPE_SEPARATOR = ":"
UNKNOWN_CHECK_NAME = "connection"
LEGACY_CAPABILITY_FIELD = "capability"

legacy_checks_adapter = TypeAdapter(list[dict[str, JsonValue]])
connection_checks_adapter = TypeAdapter(tuple[ConnectionCheck, ...])


def _existing_legacy_tables(connection: sqlite3.Connection) -> set[str]:
    rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    return {str(row[0]) for row in rows} & set(LEGACY_TABLES)


def _migrated_provider_checks(raw_checks: str) -> str:
    legacy_checks = legacy_checks_adapter.validate_json(raw_checks)
    checks = tuple(
        ConnectionCheck.model_validate(
            {
                "check_name": legacy_check.get(LEGACY_CAPABILITY_FIELD),
                **{
                    field_name: field_value
                    for field_name, field_value in legacy_check.items()
                    if field_name != LEGACY_CAPABILITY_FIELD
                },
            }
        )
        for legacy_check in legacy_checks
    )
    return connection_checks_adapter.dump_json(checks).decode()


def _infrastructure_check_name(connection_id: str, infrastructure_type: str | None) -> str:
    resolved_type = infrastructure_type or connection_id.partition(CONNECTION_ID_TYPE_SEPARATOR)[2]
    try:
        return INFRASTRUCTURE_CATALOG[InfrastructureType(resolved_type)].kind.value
    except ValueError:
        return UNKNOWN_CHECK_NAME


def _migrated_infrastructure_checks(row: sqlite3.Row, infrastructure_type: str | None) -> str:
    check = ConnectionCheck(
        check_name=_infrastructure_check_name(row["connection_id"], infrastructure_type),
        succeeded=row["state"] == ConnectionState.OK.value,
        latency_ms=row["latency_ms"],
        error=row["error"],
    )
    return connection_checks_adapter.dump_json((check,)).decode()


def _migrate_connections(connection: sqlite3.Connection, tables: set[str]) -> int:
    migrated = 0
    if "provider_connections" in tables:
        migrated += connection.execute(
            "INSERT OR IGNORE INTO connections (connection_id, connection_domain, connection_type, "
            "display_name, enabled_capabilities, settings, secret_hints, encrypted_secrets, "
            "created_at, updated_at) SELECT connection_id, :domain, provider_type, display_name, "
            "enabled_capabilities, settings, secret_hints, encrypted_secrets, created_at, "
            "updated_at FROM provider_connections",
            {"domain": ConnectionDomain.PROVIDER.value},
        ).rowcount
    if "infrastructure_connections" in tables:
        migrated += connection.execute(
            "INSERT OR IGNORE INTO connections (connection_id, connection_domain, connection_type, "
            "display_name, enabled_capabilities, settings, secret_hints, encrypted_secrets, "
            "created_at, updated_at) SELECT connection_id, :domain, infrastructure_type, "
            "display_name, '[]', settings, secret_hints, encrypted_secrets, created_at, "
            "updated_at FROM infrastructure_connections",
            {"domain": ConnectionDomain.INFRASTRUCTURE.value},
        ).rowcount
    return migrated


def _insert_status(
    connection: sqlite3.Connection, domain: ConnectionDomain, row: sqlite3.Row, checks: str
) -> int:
    return connection.execute(
        "INSERT OR IGNORE INTO connection_statuses "
        "(connection_id, connection_domain, state, checked_at, checks) "
        "VALUES (:connection_id, :domain, :state, :checked_at, :checks)",
        {
            "connection_id": row["connection_id"],
            "domain": domain.value,
            "state": row["state"],
            "checked_at": row["checked_at"],
            "checks": checks,
        },
    ).rowcount


def _migrate_statuses(connection: sqlite3.Connection, tables: set[str]) -> int:
    migrated = 0
    if "provider_connection_status" in tables:
        for row in connection.execute("SELECT * FROM provider_connection_status").fetchall():
            migrated += _insert_status(
                connection, ConnectionDomain.PROVIDER, row, _migrated_provider_checks(row["checks"])
            )
    if "infrastructure_connection_status" in tables:
        infrastructure_types: dict[str, str] = (
            {
                str(type_row["connection_id"]): str(type_row["infrastructure_type"])
                for type_row in connection.execute(
                    "SELECT connection_id, infrastructure_type FROM infrastructure_connections"
                ).fetchall()
            }
            if "infrastructure_connections" in tables
            else {}
        )
        for row in connection.execute("SELECT * FROM infrastructure_connection_status").fetchall():
            checks = _migrated_infrastructure_checks(
                row, infrastructure_types.get(row["connection_id"])
            )
            migrated += _insert_status(connection, ConnectionDomain.INFRASTRUCTURE, row, checks)
    return migrated


def _migrate_defaults(connection: sqlite3.Connection, tables: set[str]) -> int:
    migrated = 0
    migrated_at = datetime.now(UTC).isoformat()
    if "provider_role_defaults" in tables:
        migrated += connection.execute(
            "INSERT OR IGNORE INTO connection_defaults "
            "(connection_domain, slot, connection_id, model, updated_at) "
            "SELECT :domain, role, connection_id, model, :migrated_at FROM provider_role_defaults",
            {"domain": ConnectionDomain.PROVIDER.value, "migrated_at": migrated_at},
        ).rowcount
    if "infrastructure_kind_defaults" in tables:
        migrated += connection.execute(
            "INSERT OR IGNORE INTO connection_defaults "
            "(connection_domain, slot, connection_id, model, updated_at) "
            "SELECT :domain, kind, connection_id, NULL, :migrated_at "
            "FROM infrastructure_kind_defaults",
            {"domain": ConnectionDomain.INFRASTRUCTURE.value, "migrated_at": migrated_at},
        ).rowcount
    return migrated


def migrate_legacy_connection_tables(
    connection: sqlite3.Connection,
) -> LegacyMigrationReport | None:
    connection.row_factory = sqlite3.Row
    legacy_tables = _existing_legacy_tables(connection)
    if not legacy_tables:
        return None
    with connection:
        report = LegacyMigrationReport(
            connections_migrated=_migrate_connections(connection, legacy_tables),
            statuses_migrated=_migrate_statuses(connection, legacy_tables),
            defaults_migrated=_migrate_defaults(connection, legacy_tables),
        )
        for table in sorted(legacy_tables):
            connection.execute(f"DROP TABLE {table}")
    return report
