from pydantic import BaseModel

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.api.schemas import BatchDeleteIds
from ragson_server.application.jobs.schemas import JobStatus

TESTSET_GENERATION_STATUS_URL_TEMPLATE = "/testsets/generations/{generation_id}"


class TestsetGenerationSubmission(BaseModel):
    generation_id: str
    status: JobStatus
    status_url: str


class TestsetBatchDeleteRequest(FrozenModel):
    testset_ids: BatchDeleteIds
