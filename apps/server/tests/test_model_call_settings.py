from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_server import composition
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.application.providers.schemas import ModelCallSettingsUpdate
from ragson_server.config import MAXIMUM_PROVIDER_ATTEMPTS
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_server.infrastructure.connections.errors import ConnectionStoreError
from tests.conftest import connected_app_database
from tests.test_api_e2e import make_client

ENVIRONMENT_ATTEMPTS = 3


def make_service(app_database: SqlAppDatabase) -> ModelCallSettingsService:
    @asynccontextmanager
    async def open_app_database() -> AsyncIterator[SqlAppDatabase]:
        yield app_database

    return ModelCallSettingsService(
        open_app_database=open_app_database,
        default_attempts_per_call=ENVIRONMENT_ATTEMPTS,
    )


async def test_the_saved_attempts_survive_a_new_service_on_the_same_database(tmp_path):
    database_path = tmp_path / "app.sqlite3"
    await make_service(connected_app_database(database_path)).update(
        ModelCallSettingsUpdate(attempts_per_call=5)
    )

    reopened = make_service(connected_app_database(database_path))
    await reopened.reload()

    assert reopened.attempts_per_call() == 5


async def test_an_empty_database_uses_the_environment_attempts(tmp_path):
    service = make_service(connected_app_database(tmp_path / "app.sqlite3"))

    assert (await service.settings_view()).model_dump() == {
        "attempts_per_call": ENVIRONMENT_ATTEMPTS,
        "default_attempts_per_call": ENVIRONMENT_ATTEMPTS,
        "maximum_attempts_per_call": MAXIMUM_PROVIDER_ATTEMPTS,
    }


async def test_a_saved_value_reaches_the_next_model_call_without_a_restart(tmp_path):
    service = make_service(connected_app_database(tmp_path / "app.sqlite3"))
    call_attempts = CallAttempts(default=service.attempts_per_call)
    before = call_attempts.current()

    await service.update(ModelCallSettingsUpdate(attempts_per_call=5))

    assert (before, call_attempts.current()) == (ENVIRONMENT_ATTEMPTS, 5)


async def test_new_experiments_record_the_saved_attempts(tmp_path, monkeypatch):
    service = make_service(connected_app_database(tmp_path / "app.sqlite3"))
    await service.update(ModelCallSettingsUpdate(attempts_per_call=7))
    monkeypatch.setattr(composition, "get_model_call_settings_service", lambda: service)

    assert (await composition.get_execution_tuning()).provider_max_attempts == 7


def test_the_api_reads_saves_and_bounds_the_attempts(tmp_path):
    client, harness = make_client(tmp_path)
    with client:
        before = client.get("/providers/call-settings").json()
        saved = client.put("/providers/call-settings", json={"attempts_per_call": 5})
        too_many = client.put(
            "/providers/call-settings",
            json={"attempts_per_call": MAXIMUM_PROVIDER_ATTEMPTS + 1},
        )
        none = client.put("/providers/call-settings", json={"attempts_per_call": 0})
        after = client.get("/providers/call-settings").json()

    assert before["attempts_per_call"] == harness.settings.provider_max_attempts
    assert saved.status_code == 200, saved.text
    assert too_many.status_code == 422
    assert none.status_code == 422
    assert after["attempts_per_call"] == 5


async def test_a_failed_read_does_not_hide_the_saved_attempts_until_a_restart(
    tmp_path, monkeypatch
):
    app_database = connected_app_database(tmp_path / "app.sqlite3")
    await make_service(app_database).update(ModelCallSettingsUpdate(attempts_per_call=5))
    service = make_service(app_database)
    saved_read = type(app_database.app_settings)._get

    async def unavailable(*_arguments: object) -> None:
        raise AppDatabaseError("database is locked")

    monkeypatch.setattr(type(app_database.app_settings), "_get", unavailable)
    await service.reload()
    during_outage = service.attempts_per_call()
    monkeypatch.setattr(type(app_database.app_settings), "_get", saved_read)
    await service.reload()
    recovered = service.attempts_per_call()
    monkeypatch.setattr(type(app_database.app_settings), "_get", unavailable)
    await service.reload()

    assert (during_outage, recovered) == (ENVIRONMENT_ATTEMPTS, 5)
    assert service.attempts_per_call() == 5


async def test_an_unreadable_connection_store_keeps_the_attempts_and_lets_the_server_start():
    @asynccontextmanager
    async def open_app_database() -> AsyncIterator[SqlAppDatabase]:
        raise ConnectionStoreError(operation="read", cause="file is not a database")
        yield

    service = ModelCallSettingsService(
        open_app_database=open_app_database, default_attempts_per_call=ENVIRONMENT_ATTEMPTS
    )

    await service.reload()

    assert service.attempts_per_call() == ENVIRONMENT_ATTEMPTS
