from typing import override

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import TestsetGenerationResumeStore
from ragson_server.infrastructure.app_database.sql.tables import TESTSET_GENERATION_CHECKPOINTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlTestsetGenerationResumeStore(TestsetGenerationResumeStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _load_checkpoint(self, generation_id: str) -> str | None:
        statement = select(TESTSET_GENERATION_CHECKPOINTS.c.payload).where(
            TESTSET_GENERATION_CHECKPOINTS.c.generation_id == generation_id
        )
        async with self._engine.connect() as connection:
            return (await connection.execute(statement)).scalar_one_or_none()

    @override
    async def _save_checkpoint(self, generation_id: str, payload: str) -> None:
        row: JsonObject = {"generation_id": generation_id, "payload": payload}
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, TESTSET_GENERATION_CHECKPOINTS, [row])

    @override
    async def _clear_checkpoint(self, generation_id: str) -> None:
        statement = delete(TESTSET_GENERATION_CHECKPOINTS).where(
            TESTSET_GENERATION_CHECKPOINTS.c.generation_id == generation_id
        )
        async with self._engine.begin() as connection:
            await connection.execute(statement)
