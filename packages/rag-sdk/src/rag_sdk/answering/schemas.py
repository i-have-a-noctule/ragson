from enum import StrEnum

from pydantic import Field

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel, ModelUsage


class AnswerGeneratorName(StrEnum):
    SINGLE_PROMPT = "single_prompt"
    CITE_FIRST = "cite_first"


class AnswerRequest(FrozenModel):
    question: str = Field(min_length=1)
    chunks: tuple[RetrievedChunk, ...]


class GeneratedAnswer(FrozenModel):
    text: str
    usage: ModelUsage = ModelUsage()
