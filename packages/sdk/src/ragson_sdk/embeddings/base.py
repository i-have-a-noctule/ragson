from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from ragson_sdk.core.batching import batched
from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.schemas import summed_usage
from ragson_sdk.embeddings.errors import (
    EmbeddingCountMismatchError,
    EmbeddingDimensionsMismatchError,
)
from ragson_sdk.embeddings.schemas import (
    EmbeddingBatch,
    EmbeddingInputType,
    EmbeddingModelName,
    EmbeddingRequest,
    EmbeddingResult,
    EmbeddingVector,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.payloads import clip_texts, observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class EmbeddingModel(ModelBackedComponent):
    family: ClassVar[str] = "embedding"
    name: ClassVar[EmbeddingModelName]

    def __init__(self, *, batch_size: int, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._batch_size = batch_size

    @final
    def embed(self, request: EmbeddingRequest) -> EmbeddingResult:
        span = SpanRequest(
            name=self.span_name("embed"),
            input=clip_texts(request.texts),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "input_type": request.input_type,
                "texts": len(request.texts),
            },
        )
        with self._tracing.span(span) as observation:
            batches = [
                self._embed_batch(batch, request.input_type)
                for batch in batched(request.texts, self._batch_size)
            ]
            vectors = tuple(vector for batch in batches for vector in batch.vectors)
            _ensure_one_vector_per_text(request, vectors)
            dimensions = uniform_dimensions(vectors)
            usage = summed_usage(batch.usage for batch in batches)
            observation.update(
                ObservationUpdate(
                    metadata={"dimensions": dimensions}, usage=observation_usage(usage)
                )
            )
            return EmbeddingResult(vectors=vectors, dimensions=dimensions, usage=usage)

    @abstractmethod
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch: ...


def _ensure_one_vector_per_text(
    request: EmbeddingRequest, vectors: Sequence[EmbeddingVector]
) -> None:
    if len(vectors) != len(request.texts):
        raise EmbeddingCountMismatchError(expected=len(request.texts), received=len(vectors))


def uniform_dimensions(vectors: Sequence[EmbeddingVector]) -> int:
    dimensions = tuple(sorted({len(vector) for vector in vectors}))
    if len(dimensions) != 1:
        raise EmbeddingDimensionsMismatchError(dimensions=dimensions)
    return dimensions[0]
