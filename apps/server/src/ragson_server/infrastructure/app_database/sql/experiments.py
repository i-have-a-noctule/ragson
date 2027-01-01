import json
from collections.abc import AsyncGenerator, Sequence
from typing import override

from sqlalchemy import Delete, RowMapping, Select, delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.schemas import (
    ExperimentSummary,
    StoredExperiment,
    StoredRun,
)
from ragson_server.infrastructure.app_database.sql.tables import EXPERIMENT_RUNS, EXPERIMENTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

JSON_LIST_COLUMNS = ("strategies", "contender_names")
RUNS_PER_PAGE = 32
SUMMARY_COLUMNS = [
    column for column in EXPERIMENTS.columns if column.name in ExperimentSummary.model_fields
]


def _summary_from_row(row: RowMapping) -> ExperimentSummary:
    summary_values = {column.name: row[column.name] for column in SUMMARY_COLUMNS}
    for column_name in JSON_LIST_COLUMNS:
        stored_list = summary_values[column_name]
        if stored_list is None:
            del summary_values[column_name]
        else:
            summary_values[column_name] = json.loads(stored_list)
    return ExperimentSummary.model_validate(summary_values)


def _stored_run_from_row(row: RowMapping) -> StoredRun:
    return StoredRun(
        case_position=row["case_position"],
        run_position=row["run_position"],
        payload_json=row["payload"],
    )


def _experiment_with(experiment_id: str) -> Select[tuple[object, ...]]:
    return select(EXPERIMENTS).where(EXPERIMENTS.c.experiment_id == experiment_id)


def _runs_of(experiment_id: str) -> Select[tuple[object, ...]]:
    return (
        select(EXPERIMENT_RUNS)
        .where(EXPERIMENT_RUNS.c.experiment_id == experiment_id)
        .order_by(EXPERIMENT_RUNS.c.case_position, EXPERIMENT_RUNS.c.run_position)
    )


def _delete_runs_of(experiment_id: str) -> Delete:
    return delete(EXPERIMENT_RUNS).where(EXPERIMENT_RUNS.c.experiment_id == experiment_id)


def _run_rows(experiment: StoredExperiment) -> list[JsonObject]:
    return [
        {
            "experiment_id": experiment.summary.experiment_id,
            "case_position": run.case_position,
            "run_position": run.run_position,
            "payload": run.payload_json,
        }
        for run in experiment.runs
    ]


def _experiment_row(experiment: StoredExperiment) -> JsonObject:
    summary_values = experiment.summary.model_dump(mode="json")
    return {
        **summary_values,
        **{column: json.dumps(summary_values[column]) for column in JSON_LIST_COLUMNS},
        "payload": experiment.payload_json,
    }


class SqlExperimentStore(ExperimentStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save(self, experiment: StoredExperiment) -> None:
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, EXPERIMENTS, [_experiment_row(experiment)])
            if not experiment.holds_only_changed_runs:
                await connection.execute(_delete_runs_of(experiment.summary.experiment_id))
            await connection.run_sync(upsert_rows, EXPERIMENT_RUNS, _run_rows(experiment))

    @override
    async def _list_summaries(self, limit: int) -> Sequence[ExperimentSummary]:
        statement = select(*SUMMARY_COLUMNS).order_by(EXPERIMENTS.c.created_at.desc()).limit(limit)
        async with self._engine.connect() as connection:
            rows = (await connection.execute(statement)).mappings().all()
        return [_summary_from_row(row) for row in rows]

    @override
    async def _get(self, experiment_id: str) -> StoredExperiment | None:
        async with self._engine.connect() as connection:
            row = (await connection.execute(_experiment_with(experiment_id))).mappings().first()
            if row is None:
                return None
            run_rows = (await connection.execute(_runs_of(experiment_id))).mappings().all()
        return StoredExperiment(
            summary=_summary_from_row(row),
            payload_json=row["payload"],
            runs=tuple(_stored_run_from_row(run_row) for run_row in run_rows),
        )

    @override
    async def _get_outline(self, experiment_id: str) -> StoredExperiment | None:
        async with self._engine.connect() as connection:
            row = (await connection.execute(_experiment_with(experiment_id))).mappings().first()
        if row is None:
            return None
        return StoredExperiment(summary=_summary_from_row(row), payload_json=row["payload"])

    @override
    async def _get_run(
        self, experiment_id: str, case_position: int, run_position: int
    ) -> StoredRun | None:
        statement = select(EXPERIMENT_RUNS).where(
            EXPERIMENT_RUNS.c.experiment_id == experiment_id,
            EXPERIMENT_RUNS.c.case_position == case_position,
            EXPERIMENT_RUNS.c.run_position == run_position,
        )
        async with self._engine.connect() as connection:
            row = (await connection.execute(statement)).mappings().first()
        return None if row is None else _stored_run_from_row(row)

    @override
    async def _iter_run_pages(self, experiment_id: str) -> AsyncGenerator[tuple[StoredRun, ...]]:
        async with (
            self._engine.connect() as connection,
            connection.stream(_runs_of(experiment_id)) as run_rows,
        ):
            async for page in run_rows.mappings().partitions(RUNS_PER_PAGE):
                yield tuple(_stored_run_from_row(run_row) for run_row in page)

    @override
    async def _delete(self, experiment_id: str) -> bool:
        statement = delete(EXPERIMENTS).where(EXPERIMENTS.c.experiment_id == experiment_id)
        async with self._engine.begin() as connection:
            await connection.execute(_delete_runs_of(experiment_id))
            deleted = await connection.execute(statement)
        return deleted.rowcount > 0

    @override
    async def _iter_all(self) -> AsyncGenerator[StoredExperiment]:
        async with self._engine.connect() as connection:
            experiment_ids = (await connection.scalars(select(EXPERIMENTS.c.experiment_id))).all()
        # One at a time: a single experiment can hold hundreds of megabytes.
        for experiment_id in experiment_ids:
            experiment = await self._get(experiment_id)
            if experiment is not None:
                yield experiment
