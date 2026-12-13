from datetime import UTC, datetime

from ragson_server.infrastructure.app_database.schemas import McpClientRecord
from tests.conftest import connected_app_database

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


async def test_clients_survive_a_reopen_and_keep_the_earliest_and_latest_calls(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    await connected_app_database(database_path).mcp_clients.record(
        [_client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL)]
    )
    store = connected_app_database(database_path).mcp_clients

    await store.record(
        [_client(version="2.0", first_seen_at=RESTARTED_AT, last_seen_at=RESTARTED_AT)]
    )

    assert await store.list_all() == (
        _client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL),
    )


async def test_a_newer_report_moves_the_last_call_and_the_version(tmp_path):
    store = connected_app_database(tmp_path / "rag.sqlite3").mcp_clients
    await store.record([_client(version="2.0", first_seen_at=FIRST_CALL, last_seen_at=FIRST_CALL)])

    await store.record(
        [_client(version="2.1", first_seen_at=RESTARTED_AT, last_seen_at=LATEST_CALL)]
    )

    assert await store.list_all() == (
        _client(version="2.1", first_seen_at=FIRST_CALL, last_seen_at=LATEST_CALL),
    )


async def test_a_call_in_the_same_second_with_microseconds_counts_as_newer(tmp_path):
    store = connected_app_database(tmp_path / "rag.sqlite3").mcp_clients
    whole_second = datetime(2026, 12, 10, 9, 0, 0, tzinfo=UTC)
    half_second_later = datetime(2026, 12, 10, 9, 0, 0, 500_000, tzinfo=UTC)
    await store.record(
        [_client(version="2.0", first_seen_at=whole_second, last_seen_at=whole_second)]
    )

    await store.record(
        [_client(version="2.1", first_seen_at=half_second_later, last_seen_at=half_second_later)]
    )

    assert await store.list_all() == (
        _client(version="2.1", first_seen_at=whole_second, last_seen_at=half_second_later),
    )
