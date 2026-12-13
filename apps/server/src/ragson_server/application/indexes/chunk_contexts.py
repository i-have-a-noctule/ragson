from collections.abc import Sequence
from typing import override

from ragson_sdk.ingestion.chunk_contexts import ChunkContextCache
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.schemas import SavedChunkContext


class AppDatabaseChunkContextCache(ChunkContextCache):
    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    @override
    async def load(self, keys: Sequence[str]) -> dict[str, str]:
        async with self._open_app_database() as app_database:
            return await app_database.chunk_contexts.load(keys)

    @override
    async def save(self, key: str, context: str) -> None:
        async with self._open_app_database() as app_database:
            await app_database.chunk_contexts.save(
                SavedChunkContext(context_key=key, context=context)
            )
