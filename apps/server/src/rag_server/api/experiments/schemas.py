from typing import Annotated

from pydantic import BaseModel, StringConstraints

from rag_sdk.core.schemas import FrozenModel
from rag_server.api.schemas import BatchDeleteIds
from rag_server.application.jobs.schemas import EXPERIMENT_NAME_MAXIMUM_LENGTH, JobStatus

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
