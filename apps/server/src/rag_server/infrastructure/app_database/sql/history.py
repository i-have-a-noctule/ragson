import json
from collections.abc import Iterator, Sequence

from sqlalchemy import Engine, RowMapping, select
from sqlalchemy.exc import SQLAlchemyError
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.schemas import (
    ExecutionSummary,
    ExecutionSummaryQuery,
    StoredExecution,
)
from rag_server.infrastructure.app_database.sql.tables import EXECUTIONS
from rag_server.infrastructure.app_database.sql.upsert import upsert_rows

JSON_LIST_COLUMNS = ("knowledge_base_ids", "strategies", "index_ids")
SUMMARY_COLUMNS = [
    column for column in EXECUTIONS.columns if column.name in ExecutionSummary.model_fields
]
ITERATION_BATCH_SIZE = 500


def _summary_from_row(row: RowMapping) -> ExecutionSummary:
    summary_values = {column.name: row[column.name] for column in SUMMARY_COLUMNS}
    for column_name in JSON_LIST_COLUMNS:
        summary_values[column_name] = json.loads(summary_values[column_name])
    return ExecutionSummary.model_validate(summary_values)


def _stored_execution_from_row(row: RowMapping) -> StoredExecution:
    return StoredExecution(summary=_summary_from_row(row), payload_json=row["payload"])


def _execution_row(execution: StoredExecution) -> JsonObject:
    summary_values = execution.summary.model_dump(mode="json")
    return {
        **summary_values,
        **{column: json.dumps(summary_values[column]) for column in JSON_LIST_COLUMNS},
        "payload": execution.payload_json,
    }


class SqlExecutionHistoryStore(ExecutionHistoryStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save(self, execution: StoredExecution) -> None:
        with self._engine.begin() as connection:
            upsert_rows(connection, EXECUTIONS, [_execution_row(execution)])

    @override
    def _list_summaries(self, query: ExecutionSummaryQuery) -> Sequence[ExecutionSummary]:
        statement = (
            select(*SUMMARY_COLUMNS).order_by(EXECUTIONS.c.created_at.desc()).limit(query.limit)
        )
        if query.kind is not None:
            statement = statement.where(EXECUTIONS.c.kind == query.kind)
        with self._engine.connect() as connection:
            rows = connection.execute(statement).mappings().all()
        return [_summary_from_row(row) for row in rows]

    @override
    def _get(self, execution_id: str) -> StoredExecution | None:
        statement = select(EXECUTIONS).where(EXECUTIONS.c.execution_id == execution_id)
        with self._engine.connect() as connection:
            row = connection.execute(statement).mappings().first()
        return None if row is None else _stored_execution_from_row(row)

    @override
    def _iter_all(self) -> Iterator[StoredExecution]:
        statement = select(EXECUTIONS).execution_options(yield_per=ITERATION_BATCH_SIZE)
        with self._engine.connect() as connection:
            for row in connection.execute(statement).mappings():
                yield _stored_execution_from_row(row)
