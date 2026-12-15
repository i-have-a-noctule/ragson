from datetime import datetime

from pydantic import BaseModel, Field, PrivateAttr

from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_server.application.jobs.schemas import JobStatus
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.testset_generation.events import GenerationEvents
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_TESTSET_NAME_LENGTH,
    TestPlan,
    TestsetDepth,
)


class TestsetGenerationRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    depth: TestsetDepth = TestsetDepth.BALANCED
    name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    language_model: ProviderSelection | None = None


class TestsetGeneration(BaseModel):
    generation_id: str
    knowledge_base_id: str
    knowledge_base_name: str
    depth: TestsetDepth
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
    _events: GenerationEvents = PrivateAttr(default_factory=GenerationEvents)

    @property
    def events(self) -> GenerationEvents:
        """The live activity of the job, kept as long as the registry keeps the job."""
        return self._events
