import json
from collections.abc import Iterator, Sequence
from typing import override

from sqlalchemy import Engine, RowMapping, delete, select
from sqlalchemy.exc import SQLAlchemyError

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.schemas import (
    ExperimentSummary,
    StoredExperiment,
)
from ragson_server.infrastructure.app_database.sql.tables import EXPERIMENTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

JSON_LIST_COLUMNS = ("strategies", "contender_names")
SUMMARY_COLUMNS = [
    column for column in EXPERIMENTS.columns if column.name in ExperimentSummary.model_fields
]
ITERATION_BATCH_SIZE = 500


def _summary_from_row(row: RowMapping) -> ExperimentSummary:
    summary_values = {column.name: row[column.name] for column in SUMMARY_COLUMNS}
    for column_name in JSON_LIST_COLUMNS:
        stored_list = summary_values[column_name]
        if stored_list is None:
            del summary_values[column_name]
        else:
            summary_values[column_name] = json.loads(stored_list)
    return ExperimentSummary.model_validate(summary_values)


def _stored_experiment_from_row(row: RowMapping) -> StoredExperiment:
    return StoredExperiment(summary=_summary_from_row(row), payload_json=row["payload"])


def _experiment_row(experiment: StoredExperiment) -> JsonObject:
    summary_values = experiment.summary.model_dump(mode="json")
    return {
        **summary_values,
        **{column: json.dumps(summary_values[column]) for column in JSON_LIST_COLUMNS},
        "payload": experiment.payload_json,
    }


class SqlExperimentStore(ExperimentStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save(self, experiment: StoredExperiment) -> None:
        with self._engine.begin() as connection:
            upsert_rows(connection, EXPERIMENTS, [_experiment_row(experiment)])

    @override
    def _list_summaries(self, limit: int) -> Sequence[ExperimentSummary]:
        statement = select(*SUMMARY_COLUMNS).order_by(EXPERIMENTS.c.created_at.desc()).limit(limit)
        with self._engine.connect() as connection:
            rows = connection.execute(statement).mappings().all()
        return [_summary_from_row(row) for row in rows]

    @override
    def _get(self, experiment_id: str) -> StoredExperiment | None:
        statement = select(EXPERIMENTS).where(EXPERIMENTS.c.experiment_id == experiment_id)
        with self._engine.connect() as connection:
            row = connection.execute(statement).mappings().first()
        return None if row is None else _stored_experiment_from_row(row)

    @override
    def _delete(self, experiment_id: str) -> bool:
        statement = delete(EXPERIMENTS).where(EXPERIMENTS.c.experiment_id == experiment_id)
        with self._engine.begin() as connection:
            deleted = connection.execute(statement)
        return deleted.rowcount > 0

    @override
    def _iter_all(self) -> Iterator[StoredExperiment]:
        statement = select(EXPERIMENTS).execution_options(yield_per=ITERATION_BATCH_SIZE)
        with self._engine.connect() as connection:
            for row in connection.execute(statement).mappings():
                yield _stored_experiment_from_row(row)
