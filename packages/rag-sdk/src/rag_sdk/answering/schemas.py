from enum import StrEnum

from pydantic import Field

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_sdk.language_models.schemas import CompletionRequest


class AnswerGeneratorName(StrEnum):
    SINGLE_PROMPT = "single_prompt"
    CITE_FIRST = "cite_first"


class AnswerRequest(FrozenModel):
    question: str = Field(min_length=1)
    chunks: tuple[RetrievedChunk, ...]


class SentPrompt(FrozenModel):
    prompt_name: str
    prompt_version: str
    data: str

    @classmethod
    def of(cls, completion_request: CompletionRequest) -> "SentPrompt":
        return cls(
            prompt_name=completion_request.prompt_name or "",
            prompt_version=completion_request.prompt_version or "",
            data=completion_request.messages[-1].content or "",
        )


class GeneratedAnswer(FrozenModel):
    text: str
    usage: ModelUsage = ModelUsage()
    sent_prompt: SentPrompt | None = None
