from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

from ragson_sdk.evaluation.schemas import JudgePrompt
from ragson_server.application.evaluators.schemas import (
    EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
    Criterion,
)


class JudgePromptWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    instructions: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH
        ),
    ]
    pass_criterion: Criterion
    fail_criterion: Criterion


class JudgePromptEntry(JudgePrompt):
    default: JudgePrompt
    is_edited: bool
    updated_at: datetime | None
