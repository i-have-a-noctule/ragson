from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from ragson_sdk.core.batching import batched
from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.schemas import summed_usage
from ragson_sdk.embeddings.errors import (
    EmbeddingCountMismatchError,
    EmbeddingDimensionsMismatchError,
    LateChunkingUnsupportedError,
)
from ragson_sdk.embeddings.schemas import (
    EmbeddingBatch,
    EmbeddingInputType,
    EmbeddingModelName,
    EmbeddingRequest,
    EmbeddingResult,
    EmbeddingVector,
    PassagesEmbeddingRequest,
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

    @property
    def texts_per_request(self) -> int:
        return self._batch_size

    @final
    async def embed(self, request: EmbeddingRequest) -> EmbeddingResult:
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
                await self._embed_batch(batch, request.input_type)
                for batch in batched(request.texts, self._batch_size)
            ]
            vectors = tuple(vector for batch in batches for vector in batch.vectors)
            _ensure_one_vector_per_text(request.texts, vectors)
            dimensions = uniform_dimensions(vectors)
            usage = summed_usage(batch.usage for batch in batches)
            observation.update(
                ObservationUpdate(
                    metadata={"dimensions": dimensions}, usage=observation_usage(usage)
                )
            )
            return EmbeddingResult(vectors=vectors, dimensions=dimensions, usage=usage)

    @property
    def supports_late_chunking(self) -> bool:
        return False

    @final
    async def embed_passages(self, request: PassagesEmbeddingRequest) -> EmbeddingResult:
        """One vector per passage, each pooled from a reading of the whole document."""
        if not self.supports_late_chunking:
            raise LateChunkingUnsupportedError(model_name=self.model_name)
        span = SpanRequest(
            name=self.span_name("embed_passages"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "passages": len(request.passages),
            },
        )
        with self._tracing.span(span) as observation:
            batch = await self._embed_passages(request.passages)
            _ensure_one_vector_per_text(request.passages, batch.vectors)
            dimensions = uniform_dimensions(batch.vectors)
            observation.update(
                ObservationUpdate(
                    metadata={"dimensions": dimensions}, usage=observation_usage(batch.usage)
                )
            )
            return EmbeddingResult(vectors=batch.vectors, dimensions=dimensions, usage=batch.usage)

    async def _embed_passages(self, passages: tuple[str, ...]) -> EmbeddingBatch:
        raise LateChunkingUnsupportedError(model_name=self.model_name)

    @abstractmethod
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch: ...


def _ensure_one_vector_per_text(texts: Sequence[str], vectors: Sequence[EmbeddingVector]) -> None:
    if len(vectors) != len(texts):
        raise EmbeddingCountMismatchError(expected=len(texts), received=len(vectors))


def uniform_dimensions(vectors: Sequence[EmbeddingVector]) -> int:
    dimensions = tuple(sorted({len(vector) for vector in vectors}))
    if len(dimensions) != 1:
        raise EmbeddingDimensionsMismatchError(dimensions=dimensions)
    return dimensions[0]
