from collections.abc import Sequence
from typing import override

from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import TestsetGenerationResumeStore
from ragson_server.infrastructure.app_database.schemas import PendingTestsetGeneration
from ragson_server.infrastructure.app_database.sql.tables import (
    PENDING_TESTSET_GENERATIONS,
    TESTSET_GENERATION_CHECKPOINTS,
)
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


def _pending_generation(payload: str) -> PendingTestsetGeneration | None:
    try:
        return PendingTestsetGeneration.model_validate_json(payload)
    except ValidationError as error:
        logger.warning("pending_testset_generation_unreadable", reason=type(error).__name__)
        return None


class SqlTestsetGenerationResumeStore(TestsetGenerationResumeStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save_pending(self, generation: PendingTestsetGeneration) -> None:
        row: JsonObject = {
            "generation_id": generation.generation_id,
            "payload": generation.model_dump_json(),
        }
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, PENDING_TESTSET_GENERATIONS, [row])

    @override
    async def _delete_pending(self, generation_id: str) -> None:
        statement = delete(PENDING_TESTSET_GENERATIONS).where(
            PENDING_TESTSET_GENERATIONS.c.generation_id == generation_id
        )
        async with self._engine.begin() as connection:
            await connection.execute(statement)

    @override
    async def _list_pending(self) -> Sequence[PendingTestsetGeneration]:
        async with self._engine.connect() as connection:
            payloads = await connection.scalars(select(PENDING_TESTSET_GENERATIONS.c.payload))
            pending_generations = map(_pending_generation, payloads.all())
        return [generation for generation in pending_generations if generation is not None]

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
