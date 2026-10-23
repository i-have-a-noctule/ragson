import json
from collections import defaultdict
from collections.abc import Iterator, Sequence
from datetime import datetime

from sqlalchemy import Connection, Engine, RowMapping, delete, func, insert, select, update
from sqlalchemy.exc import SQLAlchemyError
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_server.infrastructure.app_database.base import DatasetStore
from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetCase,
    DatasetGenerationSummary,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.app_database.sql.tables import (
    DATASET_CASES,
    DATASET_KNOWLEDGE_BASES,
    DATASETS,
)
from rag_server.infrastructure.app_database.sql.upsert import upsert_rows

CASE_COUNT_LABEL = "case_count"
FIRST_CASE_POSITION = 0
NEXT_POSITION_OFFSET = 1
NO_CASES = 0
SUMMARY_COLUMNS = (
    DATASETS.c.dataset_id,
    DATASETS.c.name,
    DATASETS.c.description,
    DATASETS.c.source,
    DATASETS.c.created_at,
    DATASETS.c.updated_at,
)


def _dataset_row(dataset: Dataset) -> JsonObject:
    return {
        "dataset_id": dataset.dataset_id,
        "name": dataset.name,
        "description": dataset.description,
        "source": dataset.source,
        "created_at": dataset.created_at.isoformat(),
        "updated_at": dataset.updated_at.isoformat(),
        "generation": dataset.generation.model_dump_json() if dataset.generation else None,
    }


def _case_row(dataset_id: str, case: DatasetCase, position: int) -> JsonObject:
    return {
        "dataset_id": dataset_id,
        "case_id": case.case_id,
        "position": position,
        "question": case.question,
        "expected_answer": case.expected_answer,
        "category": case.category,
        "expected_source_paths": json.dumps(case.expected_source_paths),
    }


def _generation_from_column(generation_json: str | None) -> DatasetGenerationSummary | None:
    if generation_json is None:
        return None
    return DatasetGenerationSummary.model_validate_json(generation_json)


def _case_from_row(row: RowMapping) -> DatasetCase:
    return DatasetCase(
        case_id=row["case_id"],
        question=row["question"],
        expected_answer=row["expected_answer"],
        category=row["category"],
        expected_source_paths=tuple(json.loads(row["expected_source_paths"])),
    )


def _delete_assignments(connection: Connection, dataset_id: str) -> None:
    connection.execute(
        delete(DATASET_KNOWLEDGE_BASES).where(DATASET_KNOWLEDGE_BASES.c.dataset_id == dataset_id)
    )


def _delete_children(connection: Connection, dataset_id: str) -> None:
    connection.execute(delete(DATASET_CASES).where(DATASET_CASES.c.dataset_id == dataset_id))
    _delete_assignments(connection, dataset_id)


def _touch_dataset(connection: Connection, dataset_id: str, updated_at: datetime) -> bool:
    touched = connection.execute(
        update(DATASETS)
        .where(DATASETS.c.dataset_id == dataset_id)
        .values(updated_at=updated_at.isoformat())
    )
    return touched.rowcount > 0


def _case_position(connection: Connection, dataset_id: str, case_id: str) -> int:
    existing_position = connection.execute(
        select(DATASET_CASES.c.position).where(
            DATASET_CASES.c.dataset_id == dataset_id, DATASET_CASES.c.case_id == case_id
        )
    ).scalar_one_or_none()
    if existing_position is not None:
        return existing_position
    return connection.execute(
        select(
            func.coalesce(
                func.max(DATASET_CASES.c.position) + NEXT_POSITION_OFFSET, FIRST_CASE_POSITION
            )
        ).where(DATASET_CASES.c.dataset_id == dataset_id)
    ).scalar_one()


def _write_assignments(
    connection: Connection, dataset_id: str, knowledge_base_ids: Sequence[str]
) -> None:
    if knowledge_base_ids:
        connection.execute(
            insert(DATASET_KNOWLEDGE_BASES),
            [
                {"dataset_id": dataset_id, "knowledge_base_id": knowledge_base_id}
                for knowledge_base_id in knowledge_base_ids
            ],
        )


def write_dataset(connection: Connection, dataset: Dataset) -> None:
    upsert_rows(connection, DATASETS, [_dataset_row(dataset)])
    _delete_children(connection, dataset.dataset_id)
    if dataset.cases:
        connection.execute(
            insert(DATASET_CASES),
            [
                _case_row(dataset.dataset_id, case, position)
                for position, case in enumerate(dataset.cases)
            ],
        )
    _write_assignments(connection, dataset.dataset_id, dataset.knowledge_base_ids)


def _read_dataset(connection: Connection, dataset_id: str) -> Dataset | None:
    dataset_row = (
        connection.execute(select(DATASETS).where(DATASETS.c.dataset_id == dataset_id))
        .mappings()
        .first()
    )
    if dataset_row is None:
        return None
    case_rows = (
        connection.execute(
            select(DATASET_CASES)
            .where(DATASET_CASES.c.dataset_id == dataset_id)
            .order_by(DATASET_CASES.c.position)
        )
        .mappings()
        .all()
    )
    knowledge_base_ids = (
        connection.execute(
            select(DATASET_KNOWLEDGE_BASES.c.knowledge_base_id).where(
                DATASET_KNOWLEDGE_BASES.c.dataset_id == dataset_id
            )
        )
        .scalars()
        .all()
    )
    return Dataset.model_validate(
        {
            **dataset_row,
            "generation": _generation_from_column(dataset_row["generation"]),
            "knowledge_base_ids": tuple(knowledge_base_ids),
            "cases": tuple(_case_from_row(case_row) for case_row in case_rows),
        }
    )


class SqlDatasetStore(DatasetStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save(self, dataset: Dataset) -> None:
        with self._engine.begin() as connection:
            write_dataset(connection, dataset)

    @override
    def _get(self, dataset_id: str) -> Dataset | None:
        with self._engine.connect() as connection:
            return _read_dataset(connection, dataset_id)

    @override
    def _contains(self, dataset_id: str) -> bool:
        statement = select(DATASETS.c.dataset_id).where(DATASETS.c.dataset_id == dataset_id)
        with self._engine.connect() as connection:
            return connection.execute(statement).scalar_one_or_none() is not None

    @override
    def _list_summaries(self, query: DatasetSummaryQuery) -> Sequence[DatasetSummary]:
        case_counts = (
            select(DATASET_CASES.c.dataset_id, func.count().label(CASE_COUNT_LABEL))
            .group_by(DATASET_CASES.c.dataset_id)
            .subquery()
        )
        statement = (
            select(
                *SUMMARY_COLUMNS,
                func.coalesce(case_counts.c[CASE_COUNT_LABEL], NO_CASES).label(CASE_COUNT_LABEL),
            )
            .select_from(
                DATASETS.outerjoin(case_counts, case_counts.c.dataset_id == DATASETS.c.dataset_id)
            )
            .order_by(DATASETS.c.name, DATASETS.c.dataset_id)
            .limit(query.limit)
        )
        if query.knowledge_base_id is not None:
            assigned_dataset_ids = select(DATASET_KNOWLEDGE_BASES.c.dataset_id).where(
                DATASET_KNOWLEDGE_BASES.c.knowledge_base_id == query.knowledge_base_id
            )
            statement = statement.where(DATASETS.c.dataset_id.in_(assigned_dataset_ids))
        with self._engine.connect() as connection:
            dataset_rows = connection.execute(statement).mappings().all()
            listed_dataset_ids = [dataset_row["dataset_id"] for dataset_row in dataset_rows]
            assignment_rows = (
                connection.execute(
                    select(DATASET_KNOWLEDGE_BASES)
                    .where(DATASET_KNOWLEDGE_BASES.c.dataset_id.in_(listed_dataset_ids))
                    .order_by(DATASET_KNOWLEDGE_BASES.c.knowledge_base_id)
                )
                .mappings()
                .all()
            )
        knowledge_base_ids_by_dataset: defaultdict[str, list[str]] = defaultdict(list)
        for assignment_row in assignment_rows:
            knowledge_base_ids_by_dataset[assignment_row["dataset_id"]].append(
                assignment_row["knowledge_base_id"]
            )
        return [
            DatasetSummary.model_validate(
                {
                    **dataset_row,
                    "knowledge_base_ids": tuple(
                        knowledge_base_ids_by_dataset[dataset_row["dataset_id"]]
                    ),
                }
            )
            for dataset_row in dataset_rows
        ]

    @override
    def _delete(self, dataset_id: str) -> bool:
        with self._engine.begin() as connection:
            _delete_children(connection, dataset_id)
            deleted = connection.execute(
                delete(DATASETS).where(DATASETS.c.dataset_id == dataset_id)
            )
        return deleted.rowcount > 0

    @override
    def _update_details(
        self, dataset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool:
        with self._engine.begin() as connection:
            updated = connection.execute(
                update(DATASETS)
                .where(DATASETS.c.dataset_id == dataset_id)
                .values(name=name, description=description, updated_at=updated_at.isoformat())
            )
        return updated.rowcount > 0

    @override
    def _assign_knowledge_bases(
        self, dataset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool:
        with self._engine.begin() as connection:
            if not _touch_dataset(connection, dataset_id, updated_at):
                return False
            _delete_assignments(connection, dataset_id)
            _write_assignments(connection, dataset_id, knowledge_base_ids)
        return True

    @override
    def _save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            if not _touch_dataset(connection, dataset_id, updated_at):
                return False
            position = _case_position(connection, dataset_id, case.case_id)
            upsert_rows(connection, DATASET_CASES, [_case_row(dataset_id, case, position)])
        return True

    @override
    def _delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            deleted = connection.execute(
                delete(DATASET_CASES).where(
                    DATASET_CASES.c.dataset_id == dataset_id, DATASET_CASES.c.case_id == case_id
                )
            )
            if deleted.rowcount == 0:
                return False
            _touch_dataset(connection, dataset_id, updated_at)
        return True

    @override
    def _iter_all(self) -> Iterator[Dataset]:
        with self._engine.connect() as connection:
            dataset_ids = list(
                connection.execute(
                    select(DATASETS.c.dataset_id).order_by(DATASETS.c.dataset_id)
                ).scalars()
            )
        for dataset_id in dataset_ids:
            dataset = self._get(dataset_id)
            if dataset is not None:
                yield dataset
