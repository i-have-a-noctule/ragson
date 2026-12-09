from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.core.component import ModelBackedComponent
from rag_sdk.embedding_batches.errors import EmbeddingBatchTooLargeError
from rag_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchOutcome,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from rag_sdk.embeddings.base import uniform_dimensions
from rag_sdk.tracing.payloads import observation_usage
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class EmbeddingBatchClient(ModelBackedComponent):
    family: ClassVar[str] = "embedding_batch"
    name: ClassVar[EmbeddingBatchClientName]
    max_items_per_batch: ClassVar[int]

    @final
    def submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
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
            handle = self._submit(request)
            observation.update(ObservationUpdate(metadata={"batch_id": handle.batch_id}))
            return handle

    @final
    def poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        span = SpanRequest(
            name=self.span_name("poll"),
            metadata={"component": self.name, "batch_id": handle.batch_id},
        )
        with self._tracing.span(span) as observation:
            status = self._poll(handle)
            observation.update(ObservationUpdate(output=status.model_dump(mode="json")))
            return status

    @final
    def outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome:
        span = SpanRequest(
            name=self.span_name("outcome"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "batch_id": handle.batch_id,
            },
        )
        with self._tracing.span(span) as observation:
            outcome = self._outcome(handle)
            vectors = tuple(outcome.vectors.values())
            dimensions = uniform_dimensions(vectors) if vectors else None
            observation.update(
                ObservationUpdate(
                    metadata={
                        "dimensions": dimensions,
                        "embedded": len(vectors),
                        "failed": len(outcome.failed_item_ids),
                    },
                    usage=observation_usage(outcome.usage),
                )
            )
            return outcome.model_copy(update={"dimensions": dimensions})

    @abstractmethod
    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...

    @abstractmethod
    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...

    @abstractmethod
    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome: ...
