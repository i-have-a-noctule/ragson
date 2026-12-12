from enum import StrEnum
from typing import Literal

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel, ModelUsage

EmbeddingInputType = Literal["document", "query"]
EmbeddingVector = tuple[float, ...]


class EmbeddingModelName(StrEnum):
    LITELLM = "litellm"
    SENTENCE_TRANSFORMERS = "sentence_transformers"


class EmbeddingRequest(FrozenModel):
    texts: tuple[str, ...] = Field(min_length=1)
    input_type: EmbeddingInputType


class PassagesEmbeddingRequest(FrozenModel):
    """The passages of one document, in order."""

    passages: tuple[str, ...] = Field(min_length=1)


class EmbeddingBatch(FrozenModel):
    vectors: tuple[EmbeddingVector, ...]
    usage: ModelUsage = ModelUsage()


class EmbeddingResult(FrozenModel):
    vectors: tuple[EmbeddingVector, ...]
    dimensions: int = Field(gt=0)
    usage: ModelUsage = ModelUsage()
