from enum import StrEnum
from typing import Literal

from pydantic import Field

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.language_models.schemas import CompletionRequest


class AnswerGeneratorName(StrEnum):
    SINGLE_PROMPT = "single_prompt"
    CITE_FIRST = "cite_first"


class AnswerApproachName(StrEnum):
    DIRECT = "direct"
    QUOTE_FIRST = "quote_first"
    REASON_FIRST = "reason_first"


AnswerApproachSource = Literal["built_in", "saved"]
MAXIMUM_APPROACH_CHARACTERS = 4_000


class AnswerApproach(FrozenModel):
    """How the answer model works toward its answer; it never changes the answer rules."""

    source: AnswerApproachSource
    approach_id: str
    name: str
    text: str = Field(default="", max_length=MAXIMUM_APPROACH_CHARACTERS)


class BuiltInApproach(FrozenModel):
    approach_id: AnswerApproachName
    name: str
    description: str
    text: str

    def as_approach(self) -> AnswerApproach:
        return AnswerApproach(
            source="built_in", approach_id=self.approach_id.value, name=self.name, text=self.text
        )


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
