from collections.abc import Sequence
from typing import override

from pydantic import ValidationError
from sqlalchemy import Engine, delete, select
from sqlalchemy.exc import SQLAlchemyError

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

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save_pending(self, build: PendingIndexBuild) -> None:
        row: JsonObject = {
            "knowledge_base_id": build.knowledge_base_id,
            "embedding_model": build.embedding_model,
            "index_id": build.index_id,
            "payload": build.model_dump_json(),
        }
        with self._engine.begin() as connection:
            upsert_rows(connection, PENDING_INDEX_BUILDS, [row])

    @override
    def _delete_pending(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> None:
        statement = delete(PENDING_INDEX_BUILDS).where(
            PENDING_INDEX_BUILDS.c.knowledge_base_id == knowledge_base_id,
            PENDING_INDEX_BUILDS.c.embedding_model == embedding_model,
            PENDING_INDEX_BUILDS.c.index_id == index_id,
        )
        with self._engine.begin() as connection:
            connection.execute(statement)

    @override
    def _list_pending(self) -> Sequence[PendingIndexBuild]:
        with self._engine.connect() as connection:
            payloads = connection.execute(select(PENDING_INDEX_BUILDS.c.payload)).scalars().all()
        return [build for build in map(_pending_build, payloads) if build is not None]

    @override
    def _load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        statement = select(EMBEDDING_BATCH_CHECKPOINTS.c.payload).where(
            EMBEDDING_BATCH_CHECKPOINTS.c.collection == collection
        )
        with self._engine.connect() as connection:
            payload = connection.execute(statement).scalar_one_or_none()
        return None if payload is None else EmbeddingBatchCheckpoint.model_validate_json(payload)

    @override
    def _save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        row: JsonObject = {
            "collection": checkpoint.collection,
            "payload": checkpoint.model_dump_json(),
        }
        with self._engine.begin() as connection:
            upsert_rows(connection, EMBEDDING_BATCH_CHECKPOINTS, [row])

    @override
    def _clear_checkpoint(self, collection: str) -> None:
        statement = delete(EMBEDDING_BATCH_CHECKPOINTS).where(
            EMBEDDING_BATCH_CHECKPOINTS.c.collection == collection
        )
        with self._engine.begin() as connection:
            connection.execute(statement)
