from abc import abstractmethod
from collections.abc import AsyncGenerator
from contextlib import aclosing
from typing import ClassVar, final

from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embedding_batches.errors import EmbeddingBatchTooLargeError
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchPage,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from ragson_sdk.embeddings.base import uniform_dimensions
from ragson_sdk.embeddings.errors import EmbeddingDimensionsMismatchError
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class EmbeddingBatchClient(ModelBackedComponent):
    family: ClassVar[str] = "embedding_batch"
    name: ClassVar[EmbeddingBatchClientName]
    max_items_per_batch: ClassVar[int]

    @final
    async def submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
        if len(request.items) > self.max_items_per_batch:
            raise EmbeddingBatchTooLargeError(
                items=len(request.items), maximum_items=self.max_items_per_batch
            )
        span = SpanRequest(
            name=self.span_name("submit"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "items": len(request.items),
            },
        )
        with self._tracing.span(span) as observation:
            handle = await self._submit(request)
            observation.update(ObservationUpdate(metadata={"batch_id": handle.batch_id}))
            return handle

    @final
    async def poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        span = SpanRequest(
            name=self.span_name("poll"),
            metadata={"component": self.name, "batch_id": handle.batch_id},
        )
        with self._tracing.span(span) as observation:
            status = await self._poll(handle)
            observation.update(ObservationUpdate(output=status.model_dump(mode="json")))
            return status

    @final
    async def outcome_pages(
        self, handle: EmbeddingBatchHandle
    ) -> AsyncGenerator[EmbeddingBatchPage]:
        span = SpanRequest(
            name=self.span_name("outcome"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "batch_id": handle.batch_id,
            },
        )
        with self._tracing.span(span) as observation:
            dimensions: int | None = None
            embedded_count = 0
            async with aclosing(self._outcome_pages(handle)) as pages:
                async for page in pages:
                    page_dimensions = _page_dimensions(page)
                    if page_dimensions is not None:
                        if dimensions is not None and page_dimensions != dimensions:
                            raise EmbeddingDimensionsMismatchError(
                                dimensions=(dimensions, page_dimensions)
                            )
                        dimensions = page_dimensions
                    embedded_count += len(page.vectors)
                    yield page
            observation.update(
                ObservationUpdate(metadata={"dimensions": dimensions, "embedded": embedded_count})
            )

    @final
    async def usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        return await self._usage(handle, prompt_tokens)

    @abstractmethod
    async def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...

    @abstractmethod
    async def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...

    @abstractmethod
    def _outcome_pages(
        self, handle: EmbeddingBatchHandle
    ) -> AsyncGenerator[EmbeddingBatchPage]: ...

    @abstractmethod
    async def _usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage: ...


def _page_dimensions(page: EmbeddingBatchPage) -> int | None:
    vectors = tuple(page.vectors.values())
    return uniform_dimensions(vectors) if vectors else None
