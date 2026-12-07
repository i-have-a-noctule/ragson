from datetime import datetime

from pydantic import BaseModel, Field

from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_server.application.jobs.schemas import JobStatus
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.infrastructure.app_database.schemas import MAXIMUM_TESTSET_NAME_LENGTH, TestPlan

DEFAULT_GENERATED_CASE_COUNT = 30
MINIMUM_GENERATED_CASE_COUNT = 5


class TestsetGenerationRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    case_count: int = Field(default=DEFAULT_GENERATED_CASE_COUNT, ge=MINIMUM_GENERATED_CASE_COUNT)
    name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    language_model: ProviderSelection | None = None


class TestsetGeneration(BaseModel):
    generation_id: str
    knowledge_base_id: str
    case_count: int
    status: JobStatus = JobStatus.PENDING
    progress: ProgressUpdate | None = None
    language_model: ProviderSelection
    plan: TestPlan | None = None
    cases_kept: int = 0
    cases_dropped: int = 0
    testset_id: str | None = None
    usage: ModelUsage = ModelUsage()
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None
