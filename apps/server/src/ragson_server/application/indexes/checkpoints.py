from typing import override

from ragson_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener


class AppDatabaseEmbeddingBatchCheckpoints(EmbeddingBatchCheckpoints):
    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    @override
    async def load(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        async with self._open_app_database() as app_database:
            return await app_database.index_builds.load_checkpoint(collection)

    @override
    async def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        async with self._open_app_database() as app_database:
            await app_database.index_builds.save_checkpoint(checkpoint)

    @override
    async def clear(self, collection: str) -> None:
        async with self._open_app_database() as app_database:
            await app_database.index_builds.clear_checkpoint(collection)
