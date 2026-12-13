from abc import ABC, abstractmethod
from typing import override

from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint


class EmbeddingBatchCheckpoints(ABC):
    @abstractmethod
    async def load(self, collection: str) -> EmbeddingBatchCheckpoint | None: ...

    @abstractmethod
    async def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None: ...

    @abstractmethod
    async def clear(self, collection: str) -> None: ...


class InMemoryEmbeddingBatchCheckpoints(EmbeddingBatchCheckpoints):
    def __init__(self) -> None:
        self.checkpoints_by_collection: dict[str, EmbeddingBatchCheckpoint] = {}

    @override
    async def load(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        return self.checkpoints_by_collection.get(collection)

    @override
    async def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        self.checkpoints_by_collection[checkpoint.collection] = checkpoint

    @override
    async def clear(self, collection: str) -> None:
        self.checkpoints_by_collection.pop(collection, None)
