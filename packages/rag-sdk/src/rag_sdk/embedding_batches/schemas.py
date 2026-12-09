from enum import StrEnum
from typing import Literal

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_sdk.embeddings.schemas import EmbeddingVector

EmbeddingBatchState = Literal[
    "pending", "in_progress", "completed", "failed", "expired", "cancelled"
]
OPEN_EMBEDDING_BATCH_STATES: frozenset[EmbeddingBatchState] = frozenset({"pending", "in_progress"})


class EmbeddingBatchClientName(StrEnum):
    LITELLM = "litellm"
    OPENROUTER = "openrouter"


class EmbeddingBatchItem(FrozenModel):
    item_id: str = Field(min_length=1)
    text: str


class EmbeddingBatchSubmission(FrozenModel):
    items: tuple[EmbeddingBatchItem, ...] = Field(min_length=1)


class EmbeddingBatchHandle(FrozenModel):
    batch_id: str = Field(min_length=1)
    client: EmbeddingBatchClientName
    model: str
    item_ids: tuple[str, ...] = Field(min_length=1)
    items_per_request: int = Field(ge=1)
    provider_data: dict[str, str] = Field(default_factory=dict)

    def item_ids_of_request(self, request_index: int) -> tuple[str, ...]:
        first_item = request_index * self.items_per_request
        return self.item_ids[first_item : first_item + self.items_per_request]


class EmbeddingBatchStatus(FrozenModel):
    state: EmbeddingBatchState
    done: int = Field(default=0, ge=0)
    total: int = Field(default=0, ge=0)
    reason: str | None = None

    @property
    def is_open(self) -> bool:
        return self.state in OPEN_EMBEDDING_BATCH_STATES


class EmbeddingBatchOutcome(FrozenModel):
    vectors: dict[str, EmbeddingVector]
    failed_item_ids: tuple[str, ...] = ()
    dimensions: int | None = None
    usage: ModelUsage = ModelUsage()
