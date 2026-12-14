from collections.abc import AsyncGenerator, Sequence
from typing import ClassVar, override

from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embedding_batches.errors import EmbeddingBatchRejectedError
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchPage,
    EmbeddingBatchState,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, deterministic_vector
from ragson_sdk.tracing.base import TracingRuntime

FAKE_BATCH_ID_PREFIX = "fake-batch"
FAKE_MAX_ITEMS_PER_BATCH = 10_000
FAKE_RESULT_PAGE_ITEMS = 2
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
        partial_item_ids: frozenset[str] = frozenset(),
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        self._states = tuple(states)
        self._rejects_submit = rejects_submit
        self._failed_item_ids = failed_item_ids
        self._partial_item_ids = partial_item_ids
        self._states_by_batch_id: dict[str, EmbeddingBatchState] = {}
        self._items_by_batch_id: dict[str, tuple[EmbeddingBatchItem, ...]] = {}
        self._polls_by_batch_id: dict[str, int] = {}
        self.submissions: list[EmbeddingBatchSubmission] = []

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    async def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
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
    async def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        poll_count = self._polls_by_batch_id.get(handle.batch_id, 0)
        self._polls_by_batch_id[handle.batch_id] = poll_count + 1
        state = self._states[min(poll_count, len(self._states) - 1)]
        self._states_by_batch_id[handle.batch_id] = state
        item_count = len(handle.item_ids)
        done = item_count if state == "completed" else 0
        return EmbeddingBatchStatus(state=state, done=done, total=item_count)

    @override
    async def _outcome_pages(
        self, handle: EmbeddingBatchHandle
    ) -> AsyncGenerator[EmbeddingBatchPage]:
        items = self._items_by_batch_id[handle.batch_id]
        completed = self._states_by_batch_id.get(handle.batch_id) == "completed"
        embedded_items = [
            item
            for item in items
            if item.item_id not in self._failed_item_ids
            and (completed or item.item_id in self._partial_item_ids)
        ]
        for page_items in batched(embedded_items, FAKE_RESULT_PAGE_ITEMS):
            yield EmbeddingBatchPage(
                vectors={item.item_id: deterministic_vector(item.text) for item in page_items},
                prompt_tokens=len(page_items),
            )

    @override
    async def _usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        return ModelUsage(prompt_tokens=prompt_tokens, cost_usd=0.0, calls=1)
