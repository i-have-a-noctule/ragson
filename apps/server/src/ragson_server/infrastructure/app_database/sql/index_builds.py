from collections.abc import Sequence
from typing import override

from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.base import IndexBuildResumeStore
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from ragson_server.infrastructure.app_database.sql.tables import (
    EMBEDDING_BATCH_CHECKPOINTS,
    PENDING_INDEX_BUILDS,
)
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


def _pending_build(payload: str) -> PendingIndexBuild | None:
    try:
        return PendingIndexBuild.model_validate_json(payload)
    except ValidationError as error:
        logger.warning("pending_index_build_unreadable", reason=str(error))
        return None


class SqlIndexBuildResumeStore(IndexBuildResumeStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save_pending(self, build: PendingIndexBuild) -> None:
        row: JsonObject = {
            "knowledge_base_id": build.knowledge_base_id,
            "embedding_model": build.embedding_model,
            "index_id": build.index_id,
            "payload": build.model_dump_json(),
        }
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, PENDING_INDEX_BUILDS, [row])

    @override
    async def _delete_pending(
        self, knowledge_base_id: str, embedding_model: str, index_id: str
    ) -> None:
        statement = delete(PENDING_INDEX_BUILDS).where(
            PENDING_INDEX_BUILDS.c.knowledge_base_id == knowledge_base_id,
            PENDING_INDEX_BUILDS.c.embedding_model == embedding_model,
            PENDING_INDEX_BUILDS.c.index_id == index_id,
        )
        async with self._engine.begin() as connection:
            await connection.execute(statement)

    @override
    async def _list_pending(self) -> Sequence[PendingIndexBuild]:
        async with self._engine.connect() as connection:
            payloads = await connection.scalars(select(PENDING_INDEX_BUILDS.c.payload))
            pending_builds = map(_pending_build, payloads.all())
        return [build for build in pending_builds if build is not None]

    @override
    async def _load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        statement = select(EMBEDDING_BATCH_CHECKPOINTS.c.payload).where(
            EMBEDDING_BATCH_CHECKPOINTS.c.collection == collection
        )
        async with self._engine.connect() as connection:
            payload = (await connection.execute(statement)).scalar_one_or_none()
        return None if payload is None else EmbeddingBatchCheckpoint.model_validate_json(payload)

    @override
    async def _save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        row: JsonObject = {
            "collection": checkpoint.collection,
            "payload": checkpoint.model_dump_json(),
        }
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, EMBEDDING_BATCH_CHECKPOINTS, [row])

    @override
    async def _clear_checkpoint(self, collection: str) -> None:
        statement = delete(EMBEDDING_BATCH_CHECKPOINTS).where(
            EMBEDDING_BATCH_CHECKPOINTS.c.collection == collection
        )
        async with self._engine.begin() as connection:
            await connection.execute(statement)
