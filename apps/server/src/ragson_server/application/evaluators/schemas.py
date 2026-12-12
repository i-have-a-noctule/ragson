from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from ragson_sdk.evaluation.evaluator_prompts import EVALUATOR_VARIABLE_NAMES, unknown_placeholders
from ragson_sdk.evaluation.schemas import CustomEvaluatorDefinition

EVALUATOR_NAME_MAXIMUM_LENGTH = 120
EVALUATOR_DESCRIPTION_MAXIMUM_LENGTH = 500
EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH = 4_000
EVALUATOR_CRITERION_MAXIMUM_LENGTH = 500

REPEATED_EVALUATOR_MESSAGE = "each evaluator can be chosen once"

EvaluatorSource = Literal["built_in", "saved"]
Criterion = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=EVALUATOR_CRITERION_MAXIMUM_LENGTH
    ),
]


class EvaluatorWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=EVALUATOR_NAME_MAXIMUM_LENGTH
        ),
    ]
    description: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=EVALUATOR_DESCRIPTION_MAXIMUM_LENGTH),
    ] = ""
    instruction: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH
        ),
    ]
    pass_criterion: Criterion
    fail_criterion: Criterion

    @field_validator("instruction")
    @classmethod
    def placeholders_are_known(cls, instruction: str) -> str:
        unknown = unknown_placeholders(instruction)
        if unknown:
            known = ", ".join(sorted(EVALUATOR_VARIABLE_NAMES))
            raise ValueError(
                f"unknown placeholders {', '.join(sorted(unknown))}; use one of {known}"
            )
        return instruction


class EvaluatorEntry(BaseModel):
    evaluator_id: str
    source: EvaluatorSource
    name: str
    description: str
    instruction: str
    pass_criterion: str
    fail_criterion: str
    version: str
    updated_at: datetime | None


class EvaluatorVariable(BaseModel):
    name: str
    description: str


class EvaluatorList(BaseModel):
    variables: list[EvaluatorVariable]
    evaluators: list[EvaluatorEntry]


class EvaluatorChoice(BaseModel):
    """The evaluator an experiment asks for; the server stores a full copy of it."""

    model_config = ConfigDict(extra="forbid")

    source: EvaluatorSource
    evaluator_id: str = Field(min_length=1)


def has_repeated_evaluators(choices: list[EvaluatorChoice]) -> bool:
    chosen = [(choice.source, choice.evaluator_id) for choice in choices]
    return len(chosen) != len(set(chosen))


class StoredEvaluator(BaseModel):
    source: EvaluatorSource
    evaluator_id: str
    name: str
    description: str = ""
    instruction: str
    pass_criterion: str
    fail_criterion: str
    version: str

    def as_definition(self) -> CustomEvaluatorDefinition:
        return CustomEvaluatorDefinition(
            evaluator_id=self.evaluator_id,
            name=self.name,
            instruction=self.instruction,
            pass_criterion=self.pass_criterion,
            fail_criterion=self.fail_criterion,
        )


class EvaluatorTrialSamples(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["samples"] = "samples"


class EvaluatorTrialAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["answer"] = "answer"
    experiment_id: str = Field(min_length=1)
    case_id: str = Field(min_length=1)
    contender_id: str = Field(min_length=1)


class EvaluatorTrialRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    evaluator: EvaluatorWrite
    target: Annotated[EvaluatorTrialSamples | EvaluatorTrialAnswer, Field(discriminator="kind")]


class EvaluatorTrialResult(BaseModel):
    label: str
    question: str
    answer: str
    score: float | None
    reason: str


class EvaluatorTrial(BaseModel):
    results: list[EvaluatorTrialResult]
    cost_usd: float | None
