from collections.abc import Callable
from typing import override

from ragson_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.base import IndexBuildResumeStore


class AppDatabaseEmbeddingBatchCheckpoints(EmbeddingBatchCheckpoints):
    def __init__(self, *, resume_store: Callable[[], IndexBuildResumeStore]) -> None:
        self._resume_store = resume_store

    @override
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        return self._resume_store().load_checkpoint(collection)

    @override
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        self._resume_store().save_checkpoint(checkpoint)

    @override
    def clear(self, collection: str) -> None:
        self._resume_store().clear_checkpoint(collection)
