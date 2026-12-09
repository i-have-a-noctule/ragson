from collections.abc import Sequence
from typing import ClassVar, override

from rag_sdk.core.schemas import ModelUsage
from rag_sdk.embedding_batches.base import EmbeddingBatchClient
from rag_sdk.embedding_batches.errors import EmbeddingBatchRejectedError
from rag_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchOutcome,
    EmbeddingBatchState,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from rag_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from rag_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from rag_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, deterministic_vector
from rag_sdk.tracing.base import TracingRuntime

FAKE_BATCH_ID_PREFIX = "fake-batch"
FAKE_MAX_ITEMS_PER_BATCH = 10_000
COMPLETED_ONLY: tuple[EmbeddingBatchState, ...] = ("completed",)


class FakeEmbeddingBatchClient(EmbeddingBatchClient):
    name: ClassVar[EmbeddingBatchClientName] = EmbeddingBatchClientName.LITELLM
    max_items_per_batch: ClassVar[int] = FAKE_MAX_ITEMS_PER_BATCH

    def __init__(
        self,
        model_name: str = FAKE_EMBEDDINGS_MODEL_NAME,
        *,
        states: Sequence[EmbeddingBatchState] = COMPLETED_ONLY,
        rejects_submit: bool = False,
        failed_item_ids: frozenset[str] = frozenset(),
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        self._states = tuple(states)
        self._rejects_submit = rejects_submit
        self._failed_item_ids = failed_item_ids
        self._items_by_batch_id: dict[str, tuple[EmbeddingBatchItem, ...]] = {}
        self._polls_by_batch_id: dict[str, int] = {}
        self.submissions: list[EmbeddingBatchSubmission] = []

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
        if self._rejects_submit:
            raise EmbeddingBatchRejectedError("fake provider rejected the batch")
        self.submissions.append(request)
        batch_id = f"{FAKE_BATCH_ID_PREFIX}-{len(self.submissions)}"
        self._items_by_batch_id[batch_id] = request.items
        return EmbeddingBatchHandle(
            batch_id=batch_id,
            client=self.name,
            model=self._model_name,
            item_ids=tuple(item.item_id for item in request.items),
            items_per_request=1,
        )

    @override
    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        poll_count = self._polls_by_batch_id.get(handle.batch_id, 0)
        self._polls_by_batch_id[handle.batch_id] = poll_count + 1
        state = self._states[min(poll_count, len(self._states) - 1)]
        item_count = len(handle.item_ids)
        done = item_count if state == "completed" else 0
        return EmbeddingBatchStatus(state=state, done=done, total=item_count)

    @override
    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome:
        items = self._items_by_batch_id[handle.batch_id]
        embedded_items = [item for item in items if item.item_id not in self._failed_item_ids]
        return EmbeddingBatchOutcome(
            vectors={item.item_id: deterministic_vector(item.text) for item in embedded_items},
            failed_item_ids=tuple(
                item.item_id for item in items if item.item_id in self._failed_item_ids
            ),
            usage=ModelUsage(prompt_tokens=len(embedded_items), cost_usd=0.0),
        )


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
