import json
from collections import defaultdict
from collections.abc import Iterator, Sequence
from datetime import datetime
from typing import override

from sqlalchemy import Connection, Engine, RowMapping, delete, func, insert, select, update
from sqlalchemy.exc import SQLAlchemyError

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import TestsetStore
from ragson_server.infrastructure.app_database.schemas import (
    Testset,
    TestsetCase,
    TestsetGenerationSummary,
    TestsetSummary,
    TestsetSummaryQuery,
)
from ragson_server.infrastructure.app_database.sql.tables import (
    TESTSET_CASES,
    TESTSET_KNOWLEDGE_BASES,
    TESTSETS,
)
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

CASE_COUNT_LABEL = "case_count"
FIRST_CASE_POSITION = 0
NEXT_POSITION_OFFSET = 1
NO_CASES = 0
SUMMARY_COLUMNS = (
    TESTSETS.c.testset_id,
    TESTSETS.c.name,
    TESTSETS.c.description,
    TESTSETS.c.source,
    TESTSETS.c.created_at,
    TESTSETS.c.updated_at,
)


def _testset_row(testset: Testset) -> JsonObject:
    return {
        "testset_id": testset.testset_id,
        "name": testset.name,
        "description": testset.description,
        "source": testset.source,
        "created_at": testset.created_at.isoformat(),
        "updated_at": testset.updated_at.isoformat(),
        "generation": testset.generation.model_dump_json() if testset.generation else None,
    }


def _case_row(testset_id: str, case: TestsetCase, position: int) -> JsonObject:
    return {
        "testset_id": testset_id,
        "case_id": case.case_id,
        "position": position,
        "question": case.question,
        "expected_answer": case.expected_answer,
        "category": case.category,
        "expected_source_paths": json.dumps(case.expected_source_paths),
    }


def _generation_from_column(generation_json: str | None) -> TestsetGenerationSummary | None:
    if generation_json is None:
        return None
    return TestsetGenerationSummary.model_validate_json(generation_json)


def _case_from_row(row: RowMapping) -> TestsetCase:
    return TestsetCase(
        case_id=row["case_id"],
        question=row["question"],
        expected_answer=row["expected_answer"],
        category=row["category"],
        expected_source_paths=tuple(json.loads(row["expected_source_paths"])),
    )


def _delete_assignments(connection: Connection, testset_id: str) -> None:
    connection.execute(
        delete(TESTSET_KNOWLEDGE_BASES).where(TESTSET_KNOWLEDGE_BASES.c.testset_id == testset_id)
    )


def _delete_children(connection: Connection, testset_id: str) -> None:
    connection.execute(delete(TESTSET_CASES).where(TESTSET_CASES.c.testset_id == testset_id))
    _delete_assignments(connection, testset_id)


def _touch_testset(connection: Connection, testset_id: str, updated_at: datetime) -> bool:
    touched = connection.execute(
        update(TESTSETS)
        .where(TESTSETS.c.testset_id == testset_id)
        .values(updated_at=updated_at.isoformat())
    )
    return touched.rowcount > 0


def _case_position(connection: Connection, testset_id: str, case_id: str) -> int:
    existing_position = connection.execute(
        select(TESTSET_CASES.c.position).where(
            TESTSET_CASES.c.testset_id == testset_id, TESTSET_CASES.c.case_id == case_id
        )
    ).scalar_one_or_none()
    if existing_position is not None:
        return existing_position
    return connection.execute(
        select(
            func.coalesce(
                func.max(TESTSET_CASES.c.position) + NEXT_POSITION_OFFSET, FIRST_CASE_POSITION
            )
        ).where(TESTSET_CASES.c.testset_id == testset_id)
    ).scalar_one()


def _write_assignments(
    connection: Connection, testset_id: str, knowledge_base_ids: Sequence[str]
) -> None:
    if knowledge_base_ids:
        connection.execute(
            insert(TESTSET_KNOWLEDGE_BASES),
            [
                {"testset_id": testset_id, "knowledge_base_id": knowledge_base_id}
                for knowledge_base_id in knowledge_base_ids
            ],
        )


def write_testset(connection: Connection, testset: Testset) -> None:
    upsert_rows(connection, TESTSETS, [_testset_row(testset)])
    _delete_children(connection, testset.testset_id)
    if testset.cases:
        connection.execute(
            insert(TESTSET_CASES),
            [
                _case_row(testset.testset_id, case, position)
                for position, case in enumerate(testset.cases)
            ],
        )
    _write_assignments(connection, testset.testset_id, testset.knowledge_base_ids)


def _read_testset(connection: Connection, testset_id: str) -> Testset | None:
    testset_row = (
        connection.execute(select(TESTSETS).where(TESTSETS.c.testset_id == testset_id))
        .mappings()
        .first()
    )
    if testset_row is None:
        return None
    case_rows = (
        connection.execute(
            select(TESTSET_CASES)
            .where(TESTSET_CASES.c.testset_id == testset_id)
            .order_by(TESTSET_CASES.c.position)
        )
        .mappings()
        .all()
    )
    knowledge_base_ids = (
        connection.execute(
            select(TESTSET_KNOWLEDGE_BASES.c.knowledge_base_id).where(
                TESTSET_KNOWLEDGE_BASES.c.testset_id == testset_id
            )
        )
        .scalars()
        .all()
    )
    return Testset.model_validate(
        {
            **testset_row,
            "generation": _generation_from_column(testset_row["generation"]),
            "knowledge_base_ids": tuple(knowledge_base_ids),
            "cases": tuple(_case_from_row(case_row) for case_row in case_rows),
        }
    )


class SqlTestsetStore(TestsetStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save(self, testset: Testset) -> None:
        with self._engine.begin() as connection:
            write_testset(connection, testset)

    @override
    def _get(self, testset_id: str) -> Testset | None:
        with self._engine.connect() as connection:
            return _read_testset(connection, testset_id)

    @override
    def _contains(self, testset_id: str) -> bool:
        statement = select(TESTSETS.c.testset_id).where(TESTSETS.c.testset_id == testset_id)
        with self._engine.connect() as connection:
            return connection.execute(statement).scalar_one_or_none() is not None

    @override
    def _list_summaries(self, query: TestsetSummaryQuery) -> Sequence[TestsetSummary]:
        case_counts = (
            select(TESTSET_CASES.c.testset_id, func.count().label(CASE_COUNT_LABEL))
            .group_by(TESTSET_CASES.c.testset_id)
            .subquery()
        )
        statement = (
            select(
                *SUMMARY_COLUMNS,
                func.coalesce(case_counts.c[CASE_COUNT_LABEL], NO_CASES).label(CASE_COUNT_LABEL),
            )
            .select_from(
                TESTSETS.outerjoin(case_counts, case_counts.c.testset_id == TESTSETS.c.testset_id)
            )
            .order_by(TESTSETS.c.name, TESTSETS.c.testset_id)
            .limit(query.limit)
        )
        if query.knowledge_base_id is not None:
            assigned_testset_ids = select(TESTSET_KNOWLEDGE_BASES.c.testset_id).where(
                TESTSET_KNOWLEDGE_BASES.c.knowledge_base_id == query.knowledge_base_id
            )
            statement = statement.where(TESTSETS.c.testset_id.in_(assigned_testset_ids))
        with self._engine.connect() as connection:
            testset_rows = connection.execute(statement).mappings().all()
            listed_testset_ids = [testset_row["testset_id"] for testset_row in testset_rows]
            assignment_rows = (
                connection.execute(
                    select(TESTSET_KNOWLEDGE_BASES)
                    .where(TESTSET_KNOWLEDGE_BASES.c.testset_id.in_(listed_testset_ids))
                    .order_by(TESTSET_KNOWLEDGE_BASES.c.knowledge_base_id)
                )
                .mappings()
                .all()
            )
        knowledge_base_ids_by_testset: defaultdict[str, list[str]] = defaultdict(list)
        for assignment_row in assignment_rows:
            knowledge_base_ids_by_testset[assignment_row["testset_id"]].append(
                assignment_row["knowledge_base_id"]
            )
        return [
            TestsetSummary.model_validate(
                {
                    **testset_row,
                    "knowledge_base_ids": tuple(
                        knowledge_base_ids_by_testset[testset_row["testset_id"]]
                    ),
                }
            )
            for testset_row in testset_rows
        ]

    @override
    def _delete(self, testset_id: str) -> bool:
        with self._engine.begin() as connection:
            _delete_children(connection, testset_id)
            deleted = connection.execute(
                delete(TESTSETS).where(TESTSETS.c.testset_id == testset_id)
            )
        return deleted.rowcount > 0

    @override
    def _update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool:
        with self._engine.begin() as connection:
            updated = connection.execute(
                update(TESTSETS)
                .where(TESTSETS.c.testset_id == testset_id)
                .values(name=name, description=description, updated_at=updated_at.isoformat())
            )
        return updated.rowcount > 0

    @override
    def _assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool:
        with self._engine.begin() as connection:
            if not _touch_testset(connection, testset_id, updated_at):
                return False
            _delete_assignments(connection, testset_id)
            _write_assignments(connection, testset_id, knowledge_base_ids)
        return True

    @override
    def _save_case(self, testset_id: str, case: TestsetCase, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            if not _touch_testset(connection, testset_id, updated_at):
                return False
            position = _case_position(connection, testset_id, case.case_id)
            upsert_rows(connection, TESTSET_CASES, [_case_row(testset_id, case, position)])
        return True

    @override
    def _delete_case(self, testset_id: str, case_id: str, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            deleted = connection.execute(
                delete(TESTSET_CASES).where(
                    TESTSET_CASES.c.testset_id == testset_id, TESTSET_CASES.c.case_id == case_id
                )
            )
            if deleted.rowcount == 0:
                return False
            _touch_testset(connection, testset_id, updated_at)
        return True

    @override
    def _iter_all(self) -> Iterator[Testset]:
        with self._engine.connect() as connection:
            testset_ids = list(
                connection.execute(
                    select(TESTSETS.c.testset_id).order_by(TESTSETS.c.testset_id)
                ).scalars()
            )
        for testset_id in testset_ids:
            testset = self._get(testset_id)
            if testset is not None:
                yield testset
