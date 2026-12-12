from collections.abc import Callable, Sequence
from typing import override

from ragson_sdk.ingestion.chunk_contexts import ChunkContextCache
from ragson_server.infrastructure.app_database.base import ChunkContextStore
from ragson_server.infrastructure.app_database.schemas import SavedChunkContext


class AppDatabaseChunkContextCache(ChunkContextCache):
    def __init__(self, *, context_store: Callable[[], ChunkContextStore]) -> None:
        self._context_store = context_store

    @override
    def load(self, keys: Sequence[str]) -> dict[str, str]:
        return self._context_store().load(keys)

    @override
    def save(self, key: str, context: str) -> None:
        self._context_store().save(SavedChunkContext(context_key=key, context=context))
