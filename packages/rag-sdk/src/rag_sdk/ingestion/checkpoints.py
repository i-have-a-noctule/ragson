from abc import ABC, abstractmethod
from typing import override

from rag_sdk.ingestion.schemas import EmbeddingBatchCheckpoint


class EmbeddingBatchCheckpoints(ABC):
    @abstractmethod
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None: ...

    @abstractmethod
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None: ...

    @abstractmethod
    def clear(self, collection: str) -> None: ...


class NoEmbeddingBatchCheckpoints(EmbeddingBatchCheckpoints):
    @override
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        return None

    @override
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        return None

    @override
    def clear(self, collection: str) -> None:
        return None


NO_CHECKPOINTS = NoEmbeddingBatchCheckpoints()
