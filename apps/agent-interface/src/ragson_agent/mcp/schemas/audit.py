from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.common import ApiReadModel, ToolOutput


class AuditPassageApi(ApiReadModel):
    concept_path: str
    rank: int
    previous_rank: int | None = None
    score: float | None = None
    kept: bool
    text: str


class AuditDropApi(ApiReadModel):
    concept_path: str
    reason: str
    score: float | None = None
    detail: str | None = None


class SentPromptApi(ApiReadModel):
    prompt_name: str
    prompt_version: str
    data: str


class AuditStageApi(ApiReadModel):
    kind: str
    step: str
    latency_ms: float | None = None
    search_queries: list[str] = Field(default_factory=list[str])
    root_folders: list[str] = Field(default_factory=list[str])
    passages: list[AuditPassageApi] = Field(default_factory=list[AuditPassageApi])
    dropped: list[AuditDropApi] = Field(default_factory=list[AuditDropApi])
    prompt: SentPromptApi | None = None
    tool_arguments: JsonValue = None
    answer: str | None = None
    note: str | None = None


class RunAuditApi(ApiReadModel):
    case_id: str
    question: str
    expected_answer: str
    contender_id: str
    contender_name: str
    status: str
    error: str | None = None
    answer: str | None = None
    correctness: float | None = None
    stages: list[AuditStageApi]


class AuditStageView(ToolOutput):
    stage: str
    step: str
    latency_ms: float | None
    search_queries: list[str]
    root_folders: list[str]
    passages: list[str]
    dropped: list[str]
    tool_arguments: JsonValue
    prompt: str | None
    answer: str | None
    note: str | None


class RunAuditView(ToolOutput):
    experiment_id: str
    case_id: str
    question: str
    expected_answer: str
    contender_id: str
    contender_name: str
    status: str
    error: str | None
    answer: str | None
    correctness: float | None
    stages: list[AuditStageView]
    ui_url: str
