from collections.abc import Sequence
from typing import override

from ragson_sdk.entity_graphs.extraction import EntityExtractionCache
from ragson_sdk.entity_graphs.schemas import ChunkExtraction
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.schemas import SavedExtraction


class AppDatabaseExtractionCache(EntityExtractionCache):
    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    @override
    async def load(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]:
        async with self._open_app_database() as app_database:
            return await app_database.entity_graphs.load_extractions(chunk_keys)

    @override
    async def save(self, extraction: ChunkExtraction, *, extractor: str) -> None:
        async with self._open_app_database() as app_database:
            await app_database.entity_graphs.save_extraction(
                SavedExtraction(extractor=extractor, extraction=extraction)
            )
