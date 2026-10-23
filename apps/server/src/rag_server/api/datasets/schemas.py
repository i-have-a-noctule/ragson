from pydantic import BaseModel

from rag_server.application.jobs.schemas import JobStatus

DATASET_GENERATION_STATUS_URL_TEMPLATE = "/datasets/generations/{generation_id}"


class DatasetGenerationSubmission(BaseModel):
    generation_id: str
    status: JobStatus
    status_url: str
