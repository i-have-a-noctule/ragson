from typing import Annotated, Self

from pydantic import BaseModel, Field, StringConstraints, model_validator

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.evaluation.schemas import ScoringSwitches
from ragson_server.api.schemas import BatchDeleteIds
from ragson_server.application.evaluators.schemas import (
    REPEATED_EVALUATOR_MESSAGE,
    EvaluatorChoice,
    has_repeated_evaluators,
)
from ragson_server.application.jobs.schemas import (
    EXPERIMENT_NAME_MAXIMUM_LENGTH,
    MAXIMUM_EVALUATORS,
    JobStatus,
)

EXPERIMENT_STATUS_URL_TEMPLATE = "/experiments/{experiment_id}"


class ExperimentSubmission(BaseModel):
    experiment_id: str
    name: str
    status: JobStatus
    status_url: str


class ExecutionDefaults(BaseModel):
    max_concurrent_runs: int
    maximum_concurrent_runs: int
    provider_max_attempts: int
    maximum_provider_max_attempts: int


class ExperimentBatchDeleteRequest(FrozenModel):
    experiment_ids: BatchDeleteIds


class ExperimentRename(FrozenModel):
    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=EXPERIMENT_NAME_MAXIMUM_LENGTH
        ),
    ]


class RescoreRequest(BaseModel):
    """None keeps what the experiment stored; a value, even an empty list, replaces it."""

    evaluators: list[EvaluatorChoice] | None = Field(default=None, max_length=MAXIMUM_EVALUATORS)
    scoring: ScoringSwitches | None = None

    @model_validator(mode="after")
    def evaluators_are_unique(self) -> Self:
        if self.evaluators is not None and has_repeated_evaluators(self.evaluators):
            raise ValueError(REPEATED_EVALUATOR_MESSAGE)
        return self
