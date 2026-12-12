from datetime import UTC, datetime

from ragson_server.infrastructure.app_database.schemas import McpClientRecord
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase

FIRST_CALL = datetime(2026, 12, 8, 9, tzinfo=UTC)
LATEST_CALL = datetime(2026, 12, 10, 9, tzinfo=UTC)
RESTARTED_AT = datetime(2026, 12, 9, 9, tzinfo=UTC)


def _client(*, version: str, first_seen_at: datetime, last_seen_at: datetime) -> McpClientRecord:
    return McpClientRecord(
        client_name="claude-code",
        client_version=version,
        first_seen_at=first_seen_at,
        last_seen_at=last_seen_at,
    )


def test_clients_survive_a_reopen_and_keep_the_earliest_and_latest_calls(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    SqlAppDatabase.for_sqlite(database_path=database_path).mcp_clients.record(
        [_client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL)]
    )
    store = SqlAppDatabase.for_sqlite(database_path=database_path).mcp_clients

    store.record([_client(version="2.0", first_seen_at=RESTARTED_AT, last_seen_at=RESTARTED_AT)])

    assert store.list_all() == (
        _client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL),
    )


def test_a_newer_report_moves_the_last_call_and_the_version(tmp_path):
    store = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").mcp_clients
    store.record([_client(version="2.0", first_seen_at=FIRST_CALL, last_seen_at=FIRST_CALL)])

    store.record([_client(version="2.1", first_seen_at=RESTARTED_AT, last_seen_at=LATEST_CALL)])

    assert store.list_all() == (
        _client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL),
    )


def test_a_call_in_the_same_second_with_microseconds_counts_as_newer(tmp_path):
    store = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").mcp_clients
    whole_second = datetime(2026, 12, 10, 9, 0, 0, tzinfo=UTC)
    half_second_later = datetime(2026, 12, 10, 9, 0, 0, 500_000, tzinfo=UTC)
    store.record([_client(version="2.0", first_seen_at=whole_second, last_seen_at=whole_second)])

    store.record(
        [_client(version="2.1", first_seen_at=half_second_later, last_seen_at=half_second_later)]
    )

    assert store.list_all() == (
        _client(version="2.1", first_seen_at=whole_second, last_seen_at=half_second_later),
    )
