from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from ragson_sdk.answering.schemas import MAXIMUM_APPROACH_CHARACTERS, AnswerApproachSource
from ragson_sdk.prompts.schemas import PromptName

PROMPT_NAME_MAXIMUM_LENGTH = 120
PROMPT_DESCRIPTION_MAXIMUM_LENGTH = 500


class AnswerApproachChoice(BaseModel):
    """The approach a contender asks for; the server stores a full copy of it on the contender."""

    model_config = ConfigDict(extra="forbid")

    source: AnswerApproachSource
    approach_id: str = Field(min_length=1)


class PromptWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=PROMPT_NAME_MAXIMUM_LENGTH
        ),
    ]
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=PROMPT_DESCRIPTION_MAXIMUM_LENGTH)
    ] = ""
    text: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=MAXIMUM_APPROACH_CHARACTERS
        ),
    ]


class PromptEntry(BaseModel):
    prompt_id: str
    source: Literal["built_in", "saved"]
    name: str
    description: str
    text: str
    updated_at: datetime | None


class PromptList(BaseModel):
    contract: str
    prompts: list[PromptEntry]


class RenderedPrompt(BaseModel):
    prompt_name: PromptName
    used_by: str
    instruction: str
    version: str


class PromptDetail(PromptEntry):
    rendered: list[RenderedPrompt]
