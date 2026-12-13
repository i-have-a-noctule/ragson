from collections.abc import Sequence
from datetime import datetime
from typing import override

from sqlalchemy import ColumnElement, RowMapping, delete, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import EvaluatorStore
from ragson_server.infrastructure.app_database.errors import SavedEvaluatorNameTakenError
from ragson_server.infrastructure.app_database.schemas import SavedEvaluatorRecord
from ragson_server.infrastructure.app_database.sql.tables import SAVED_EVALUATORS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlEvaluatorStore(EvaluatorStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save(self, evaluator: SavedEvaluatorRecord) -> None:
        try:
            async with self._engine.begin() as connection:
                await connection.run_sync(upsert_rows, SAVED_EVALUATORS, [_row_of(evaluator)])
        except IntegrityError as error:
            raise SavedEvaluatorNameTakenError(name=evaluator.name) from error

    @override
    async def _find(self, evaluator_id: str) -> SavedEvaluatorRecord | None:
        return await self._first_where(SAVED_EVALUATORS.c.evaluator_id == evaluator_id)

    @override
    async def _find_by_name(self, name: str) -> SavedEvaluatorRecord | None:
        return await self._first_where(func.lower(SAVED_EVALUATORS.c.name) == name.lower())

    @override
    async def _list_all(self) -> Sequence[SavedEvaluatorRecord]:
        async with self._engine.connect() as connection:
            rows = (
                (
                    await connection.execute(
                        select(SAVED_EVALUATORS).order_by(SAVED_EVALUATORS.c.name)
                    )
                )
                .mappings()
                .all()
            )
        return [_record_of(row) for row in rows]

    @override
    async def _delete(self, evaluator_id: str) -> bool:
        async with self._engine.begin() as connection:
            deletion = await connection.execute(
                delete(SAVED_EVALUATORS).where(SAVED_EVALUATORS.c.evaluator_id == evaluator_id)
            )
        return deletion.rowcount > 0

    async def _first_where(self, condition: ColumnElement[bool]) -> SavedEvaluatorRecord | None:
        async with self._engine.connect() as connection:
            row = (
                (await connection.execute(select(SAVED_EVALUATORS).where(condition)))
                .mappings()
                .first()
            )
        return None if row is None else _record_of(row)


def _row_of(evaluator: SavedEvaluatorRecord) -> JsonObject:
    return {
        "evaluator_id": evaluator.evaluator_id,
        "name": evaluator.name,
        "description": evaluator.description,
        "instruction": evaluator.instruction,
        "pass_criterion": evaluator.pass_criterion,
        "fail_criterion": evaluator.fail_criterion,
        "created_at": evaluator.created_at.isoformat(),
        "updated_at": evaluator.updated_at.isoformat(),
    }


def _record_of(row: RowMapping) -> SavedEvaluatorRecord:
    return SavedEvaluatorRecord(
        evaluator_id=row["evaluator_id"],
        name=row["name"],
        description=row["description"],
        instruction=row["instruction"],
        pass_criterion=row["pass_criterion"],
        fail_criterion=row["fail_criterion"],
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )
