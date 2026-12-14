from collections.abc import Sequence
from datetime import UTC, datetime
from typing import override

from sqlalchemy import RowMapping, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import DefaultIndexStore
from ragson_server.infrastructure.app_database.schemas import DefaultIndexRecord
from ragson_server.infrastructure.app_database.sql.tables import DEFAULT_INDEXES
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlDefaultIndexStore(DefaultIndexStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _find(self, knowledge_base_id: str) -> DefaultIndexRecord | None:
        statement = select(DEFAULT_INDEXES).where(
            DEFAULT_INDEXES.c.knowledge_base_id == knowledge_base_id
        )
        async with self._engine.connect() as connection:
            row = (await connection.execute(statement)).mappings().first()
        return _record_of(row) if row else None

    @override
    async def _save(self, record: DefaultIndexRecord) -> None:
        stored_row: JsonObject = {
            "knowledge_base_id": record.knowledge_base_id,
            "vector_store_connection_id": record.vector_store_connection_id,
            "embedding_model": record.embedding_model,
            "updated_at": record.updated_at.astimezone(UTC).isoformat(),
        }
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, DEFAULT_INDEXES, [stored_row])

    @override
    async def _list_all(self) -> Sequence[DefaultIndexRecord]:
        async with self._engine.connect() as connection:
            rows = (await connection.execute(select(DEFAULT_INDEXES))).mappings().all()
        return [_record_of(row) for row in rows]


def _record_of(row: RowMapping) -> DefaultIndexRecord:
    return DefaultIndexRecord(
        knowledge_base_id=row["knowledge_base_id"],
        vector_store_connection_id=row["vector_store_connection_id"],
        embedding_model=row["embedding_model"],
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )
