from collections.abc import AsyncGenerator, Sequence
from typing import override

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.batching import batched
from ragson_server.infrastructure.app_database.base import ChunkContextStore
from ragson_server.infrastructure.app_database.schemas import SavedChunkContext
from ragson_server.infrastructure.app_database.sql.tables import CHUNK_CONTEXTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

# SQLite before 3.32 accepts at most 999 bound values in one statement.
KEYS_PER_QUERY = 500


class SqlChunkContextStore(ChunkContextStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _load(self, keys: Sequence[str]) -> dict[str, str]:
        contexts: dict[str, str] = {}
        async with self._engine.connect() as connection:
            for key_batch in batched(keys, KEYS_PER_QUERY):
                rows = await connection.execute(
                    select(CHUNK_CONTEXTS).where(CHUNK_CONTEXTS.c.context_key.in_(key_batch))
                )
                contexts.update({row.context_key: row.context for row in rows})
        return contexts

    @override
    async def _save(self, saved: SavedChunkContext) -> None:
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, CHUNK_CONTEXTS, [saved.model_dump()])

    @override
    async def _iter_all(self) -> AsyncGenerator[SavedChunkContext]:
        async with self._engine.connect() as connection:
            async for row in await connection.stream(select(CHUNK_CONTEXTS)):
                yield SavedChunkContext(context_key=row.context_key, context=row.context)
