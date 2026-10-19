from datetime import UTC, datetime, timedelta

import pytest

from rag_server.infrastructure.app_database.errors import UnknownExecutionError
from rag_server.infrastructure.app_database.schemas import (
    ExecutionKind,
    ExecutionSummary,
    ExecutionSummaryQuery,
    StoredExecution,
)
from rag_server.infrastructure.app_database.sql.app_database import SqlAppDatabase

STARTED_AT = datetime(2026, 10, 16, 3, 30, tzinfo=UTC)


def make_stored_execution(
    execution_id: str, kind: ExecutionKind, minutes_later: int
) -> StoredExecution:
    summary = ExecutionSummary(
        execution_id=execution_id,
        kind=kind,
        status="completed",
        question=f"question {execution_id}",
        knowledge_base_ids=("noctule_corp",),
        strategies=("simple", "agentic"),
        index_ids=("default",),
        run_count=2,
        scored_count=2,
        passed_count=1,
        created_at=STARTED_AT + timedelta(minutes=minutes_later),
    )
    return StoredExecution(summary=summary, payload_json=f'{{"id": "{execution_id}"}}')


def test_saved_executions_round_trip_newest_first_and_filter_by_kind(tmp_path):
    history = SqlAppDatabase.for_sqlite(database_path=tmp_path / "nested" / "rag.sqlite3").history
    older = make_stored_execution("older", "batch", 0)
    newer = make_stored_execution("newer", "single", 5)
    history.save(older)
    history.save(newer)

    summaries = history.list_summaries(ExecutionSummaryQuery(limit=10))
    batches = history.list_summaries(ExecutionSummaryQuery(limit=10, kind="batch"))

    assert [summary.execution_id for summary in summaries] == ["newer", "older"]
    assert [summary.execution_id for summary in batches] == ["older"]
    assert summaries[1] == older.summary
    assert history.get("older") == older
    assert history.list_summaries(ExecutionSummaryQuery(limit=1))[0].execution_id == "newer"


def test_saving_the_same_execution_twice_replaces_it(tmp_path):
    history = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").history
    history.save(make_stored_execution("same", "batch", 0))
    history.save(make_stored_execution("same", "batch", 1))

    (summary,) = history.list_summaries(ExecutionSummaryQuery(limit=10))

    assert summary.created_at == STARTED_AT + timedelta(minutes=1)


def test_history_survives_reopening_the_database_file(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    SqlAppDatabase.for_sqlite(database_path=database_path).history.save(
        make_stored_execution("kept", "batch", 0)
    )

    reopened = SqlAppDatabase.for_sqlite(database_path=database_path).history

    assert reopened.get("kept").summary.question == "question kept"


def test_unknown_execution_raises_domain_error(tmp_path):
    history = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").history

    with pytest.raises(UnknownExecutionError, match="missing"):
        history.get("missing")
