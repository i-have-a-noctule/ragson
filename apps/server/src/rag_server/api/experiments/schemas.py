from pydantic import BaseModel

from rag_server.application.jobs.schemas import JobStatus

EXPERIMENT_STATUS_URL_TEMPLATE = "/experiments/{experiment_id}"


class ExperimentSubmission(BaseModel):
    experiment_id: str
    name: str
    status: JobStatus
    status_url: str


class ExecutionDefaults(BaseModel):
    max_concurrent_runs: int
    maximum_concurrent_runs: int
