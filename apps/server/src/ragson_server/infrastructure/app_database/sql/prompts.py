from collections.abc import Sequence
from datetime import datetime
from typing import override

from sqlalchemy import ColumnElement, RowMapping, delete, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import PromptStore
from ragson_server.infrastructure.app_database.errors import SavedPromptNameTakenError
from ragson_server.infrastructure.app_database.schemas import SavedPromptRecord
from ragson_server.infrastructure.app_database.sql.tables import SAVED_PROMPTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlPromptStore(PromptStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save(self, prompt: SavedPromptRecord) -> None:
        try:
            async with self._engine.begin() as connection:
                await connection.run_sync(upsert_rows, SAVED_PROMPTS, [_row_of(prompt)])
        except IntegrityError as error:
            raise SavedPromptNameTakenError(name=prompt.name) from error

    @override
    async def _find(self, prompt_id: str) -> SavedPromptRecord | None:
        return await self._first_where(SAVED_PROMPTS.c.prompt_id == prompt_id)

    @override
    async def _find_by_name(self, name: str) -> SavedPromptRecord | None:
        return await self._first_where(func.lower(SAVED_PROMPTS.c.name) == name.lower())

    @override
    async def _list_all(self) -> Sequence[SavedPromptRecord]:
        async with self._engine.connect() as connection:
            rows = (
                (await connection.execute(select(SAVED_PROMPTS).order_by(SAVED_PROMPTS.c.name)))
                .mappings()
                .all()
            )
        return [_record_of(row) for row in rows]

    @override
    async def _delete(self, prompt_id: str) -> bool:
        async with self._engine.begin() as connection:
            deletion = await connection.execute(
                delete(SAVED_PROMPTS).where(SAVED_PROMPTS.c.prompt_id == prompt_id)
            )
        return deletion.rowcount > 0

    async def _first_where(self, condition: ColumnElement[bool]) -> SavedPromptRecord | None:
        async with self._engine.connect() as connection:
            row = (
                (await connection.execute(select(SAVED_PROMPTS).where(condition)))
                .mappings()
                .first()
            )
        return None if row is None else _record_of(row)


def _row_of(prompt: SavedPromptRecord) -> JsonObject:
    return {
        "prompt_id": prompt.prompt_id,
        "name": prompt.name,
        "description": prompt.description,
        "text": prompt.text,
        "created_at": prompt.created_at.isoformat(),
        "updated_at": prompt.updated_at.isoformat(),
    }


def _record_of(row: RowMapping) -> SavedPromptRecord:
    return SavedPromptRecord(
        prompt_id=row["prompt_id"],
        name=row["name"],
        description=row["description"],
        text=row["text"],
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )
