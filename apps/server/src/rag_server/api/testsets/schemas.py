from pydantic import BaseModel

from rag_sdk.core.schemas import FrozenModel
from rag_server.api.schemas import BatchDeleteIds
from rag_server.application.jobs.schemas import JobStatus

TESTSET_GENERATION_STATUS_URL_TEMPLATE = "/testsets/generations/{generation_id}"


class TestsetGenerationSubmission(BaseModel):
    generation_id: str
    status: JobStatus
    status_url: str


class TestsetBatchDeleteRequest(FrozenModel):
    testset_ids: BatchDeleteIds
