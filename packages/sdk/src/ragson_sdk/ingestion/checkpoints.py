from abc import ABC, abstractmethod
from typing import override

from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint


class EmbeddingBatchCheckpoints(ABC):
    @abstractmethod
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None: ...

    @abstractmethod
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None: ...

    @abstractmethod
    def clear(self, collection: str) -> None: ...


class InMemoryEmbeddingBatchCheckpoints(EmbeddingBatchCheckpoints):
    def __init__(self) -> None:
        self.checkpoints_by_collection: dict[str, EmbeddingBatchCheckpoint] = {}

    @override
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        return self.checkpoints_by_collection.get(collection)

    @override
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        self.checkpoints_by_collection[checkpoint.collection] = checkpoint

    @override
    def clear(self, collection: str) -> None:
        self.checkpoints_by_collection.pop(collection, None)
