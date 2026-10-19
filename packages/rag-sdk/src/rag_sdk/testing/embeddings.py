import math
from hashlib import md5
from typing import ClassVar

from typing_extensions import override

from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType, EmbeddingModelName
from rag_sdk.tracing.base import TracingRuntime

FAKE_EMBEDDINGS_MODEL_NAME = "fake-embeddings"
FAKE_EMBEDDING_BATCH_SIZE = 16
EMBEDDING_DIMENSIONS = 64


def deterministic_vector(text: str) -> tuple[float, ...]:
    vector = [0.0] * EMBEDDING_DIMENSIONS
    lowered = text.lower()
    for position in range(len(lowered) - 1):
        bigram = lowered[position : position + 2]
        bucket = int(md5(bigram.encode("utf-8")).hexdigest(), 16) % EMBEDDING_DIMENSIONS
        vector[bucket] += 1.0
    norm = math.sqrt(sum(component * component for component in vector)) or 1.0
    return tuple(component / norm for component in vector)


class FakeEmbeddingModel(EmbeddingModel):
    name: ClassVar[EmbeddingModelName] = EmbeddingModelName.LITELLM

    def __init__(
        self, model_name: str = FAKE_EMBEDDINGS_MODEL_NAME, *, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(batch_size=FAKE_EMBEDDING_BATCH_SIZE, tracing=tracing)
        self._model_name = model_name

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        return EmbeddingBatch(vectors=tuple(deterministic_vector(text) for text in texts))
