from datetime import UTC, datetime
from pathlib import Path

import pytest

from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.infrastructure.app_database.errors import SavedEvaluatorNameTakenError
from ragson_server.infrastructure.app_database.schemas import SavedEvaluatorRecord
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from tests.conftest import connected_app_database

NOW = datetime(2026, 12, 11, tzinfo=UTC)
POLICY_NUMBER = SavedEvaluatorRecord(
    evaluator_id="evl_0123456789ab",
    name="Names the policy number",
    description="",
    instruction="Answer: {{answer}}",
    pass_criterion="The answer names the policy number.",
    fail_criterion="The answer names no policy number.",
    created_at=NOW,
    updated_at=NOW,
)


def sqlite_database(path: Path) -> SqlAppDatabase:
    return connected_app_database(path)


async def test_a_saved_evaluator_is_found_by_id_and_by_name(tmp_path):
    store = sqlite_database(tmp_path / "app.sqlite3").evaluators

    await store.save(POLICY_NUMBER)

    assert await store.find(POLICY_NUMBER.evaluator_id) == POLICY_NUMBER
    assert await store.find_by_name("names the POLICY number") == POLICY_NUMBER
    assert await store.delete(POLICY_NUMBER.evaluator_id) is True
    assert await store.list_all() == ()


async def test_two_evaluators_can_not_share_a_name(tmp_path):
    store = sqlite_database(tmp_path / "app.sqlite3").evaluators
    await store.save(POLICY_NUMBER)

    with pytest.raises(SavedEvaluatorNameTakenError):
        await store.save(POLICY_NUMBER.model_copy(update={"evaluator_id": "evl_ba9876543210"}))


async def test_a_database_copy_keeps_the_saved_evaluators(tmp_path):
    source = sqlite_database(tmp_path / "source.sqlite3")
    target = sqlite_database(tmp_path / "target.sqlite3")
    await source.evaluators.save(POLICY_NUMBER)

    counts = await copy_app_data(source, target)

    assert counts.evaluators_copied == 1
    assert await target.evaluators.list_all() == (POLICY_NUMBER,)
