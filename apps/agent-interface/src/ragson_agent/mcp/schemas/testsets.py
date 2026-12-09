from pydantic import Field

from ragson_agent.mcp.schemas.common import ApiReadModel, ProgressView, ToolOutput


class TestsetRow(ApiReadModel):
    testset_id: str
    name: str
    description: str = ""
    source: str
    knowledge_base_ids: list[str] = Field(default_factory=list[str])
    case_count: int


class TestsetListing(ToolOutput):
    testsets: list[TestsetRow]
    urls: dict[str, str]


class TestsetCaseView(ApiReadModel):
    case_id: str
    question: str
    expected_answer: str
    category: str | None = None
    expected_source_paths: list[str] = Field(default_factory=list[str])


class TestsetView(ApiReadModel):
    testset_id: str
    name: str
    description: str = ""
    source: str
    knowledge_base_ids: list[str] = Field(default_factory=list[str])
    cases: list[TestsetCaseView] = Field(default_factory=list[TestsetCaseView])


class TestsetDetail(ToolOutput):
    testset_id: str
    name: str
    description: str
    source: str
    knowledge_base_ids: list[str]
    case_count: int
    cases: list[TestsetCaseView]
    url: str


class TestsetCaseInput(ToolOutput):
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = None
    expected_source_paths: list[str] = Field(default_factory=list[str])


class TestsetCaseChange(ToolOutput):
    case_id: str | None = Field(
        default=None, description="Leave out to add a case; give it to change that case."
    )
    question: str | None = None
    expected_answer: str | None = None
    category: str | None = None
    expected_source_paths: list[str] | None = None


class TestsetGenerationSubmissionView(ApiReadModel):
    generation_id: str


class TestsetGenerationView(ApiReadModel):
    generation_id: str
    knowledge_base_id: str
    depth: str
    status: str
    progress: ProgressView | None = None
    cases_kept: int = 0
    cases_dropped: int = 0
    testset_id: str | None = None
    error: str | None = None


class TestsetGenerationState(ToolOutput):
    generation_id: str
    status: str
    progress: ProgressView | None
    cases_kept: int
    testset_id: str | None
    testset_url: str | None
    tracking_url: str
    error: str | None
    next_step: str
