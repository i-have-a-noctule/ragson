from typing import Literal

from pydantic import BaseModel, ConfigDict

from ragson_sdk.evaluation.schemas import AnswerJudgment, JudgeCriterion

GoldenLabel = Literal[
    "right",
    "extra_detail",
    "partial",
    "contradiction",
    "wrong",
    "unfaithful",
    "refusal_correct",
    "refusal_wrong",
    "off_topic",
]


class GoldenCase(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    case_id: str
    label: GoldenLabel
    question: str
    expected_answer: str
    context_texts: tuple[str, ...]
    answer: str
    expected: dict[JudgeCriterion, bool]


class GoldenSet(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    cases: tuple[GoldenCase, ...]


class JudgedGoldenCase(BaseModel):
    model_config = ConfigDict(frozen=True)

    case: GoldenCase
    judgment: AnswerJudgment | None = None
    error: str | None = None


class CriterionAgreement(BaseModel):
    model_config = ConfigDict(frozen=True)

    criterion: JudgeCriterion
    accuracy: float
    false_passes: int
    false_fails: int
    mean_probability_when_true: float | None
    mean_probability_when_false: float | None


class LabelAgreement(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: GoldenLabel
    case_count: int
    accuracy: float


class Disagreement(BaseModel):
    model_config = ConfigDict(frozen=True)

    case_id: str
    criterion: JudgeCriterion
    expected: bool
    probability: float
