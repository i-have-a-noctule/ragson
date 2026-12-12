from enum import StrEnum

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel, ModelUsage, Score


class DecisionModelName(StrEnum):
    LITELLM = "litellm"


class DecisionQuestion(FrozenModel):
    question_id: str
    instructions: str
    criteria: dict[str, str] = Field(min_length=1)


class DecisionRequest(FrozenModel):
    context: dict[str, str] = Field(min_length=1)
    questions: tuple[DecisionQuestion, ...] = Field(min_length=1)


class DecisionResult(FrozenModel):
    probabilities: dict[str, Score]
    usage: ModelUsage = ModelUsage()
