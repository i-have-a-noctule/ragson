from enum import StrEnum
from typing import Literal

from pydantic import Field, JsonValue

from ragson_cli.mcp.schemas.common import ApiReadModel, ProviderSelection, ToolOutput

StrategyName = Literal[
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
    "entity_graph",
    "just_grep",
]
TieBreak = Literal["latency", "cost"]
CONTENDER_ID_PATTERN = r"^[A-Za-z0-9_-]+$"
CONTENDER_ID_MAXIMUM_LENGTH = 64
NAME_MAXIMUM_LENGTH = 120
MAXIMUM_CONTENDERS = 12
MAXIMUM_CONCURRENT_RUNS = 16
MINIMUM_SWEEP_VALUES = 2


class CaseFilter(StrEnum):
    ALL = "all"
    DISAGREE = "disagree"
    BASELINE_NOT_RIGHT = "baseline_not_right"
    NOBODY_RIGHT = "nobody_right"


class CaseOrder(StrEnum):
    TESTSET = "testset"
    HARDEST = "hardest"


class RunVerdict(StrEnum):
    CORRECT = "correct"
    WRONG = "wrong"
    NOT_JUDGED = "not_judged"
    FAILED = "failed"
    PENDING = "pending"


class ContenderModels(ToolOutput):
    llm: ProviderSelection | None = None
    enrichment_llm: ProviderSelection | None = None
    embedding: ProviderSelection | None = Field(
        default=None, description="Must be the embedding model the index was built with."
    )
    rerank: ProviderSelection | None = None
    routing_decision: ProviderSelection | None = Field(
        default=None, description="The decision model of query routing; the judge's by default."
    )
    rerank_decision: ProviderSelection | None = Field(
        default=None, description="The decision model that reranks; the judge's by default."
    )
    judge_llm: ProviderSelection | None = None


class ContenderInput(ToolOutput):
    contender_id: str = Field(pattern=CONTENDER_ID_PATTERN, max_length=CONTENDER_ID_MAXIMUM_LENGTH)
    name: str | None = Field(default=None, max_length=NAME_MAXIMUM_LENGTH)
    strategy: StrategyName
    index_id: str = "default"
    parameters: dict[str, JsonValue] = Field(
        default_factory=dict[str, JsonValue],
        description=(
            "Only the changed parameters of this strategy, from the architectures catalog of "
            "get_status."
        ),
    )
    query_enrichment: dict[str, dict[str, JsonValue]] = Field(
        default_factory=dict[str, dict[str, JsonValue]],
        description='A key turns a technique on, with its settings: {"expansion": {}}.',
    )
    models: ContenderModels = ContenderModels()
    vector_store_connection_id: str | None = Field(
        default=None,
        description=(
            "The vector store of the index, from get_knowledge_base. Leave it out for the default "
            "vector store."
        ),
    )


class ExperimentInput(ToolOutput):
    name: str = Field(min_length=1, max_length=NAME_MAXIMUM_LENGTH)
    knowledge_base_id: str = Field(min_length=1)
    testset_id: str = Field(min_length=1)
    contenders: list[ContenderInput] = Field(min_length=1, max_length=MAXIMUM_CONTENDERS)
    baseline_contender_id: str | None = Field(
        default=None, description="Defaults to the first contender."
    )
    judge_model: ProviderSelection | None = Field(
        default=None, description="The correctness judge, shared by every contender."
    )
    case_ids: list[str] | None = Field(default=None, min_length=1)
    max_concurrent_runs: int | None = Field(default=None, ge=1, le=MAXIMUM_CONCURRENT_RUNS)


class SweepInput(ToolOutput):
    parameter: str = Field(
        min_length=1,
        description=(
            "A parameter of the baseline strategy (top_k), or "
            "query_enrichment.<technique>.<setting>."
        ),
    )
    values: list[JsonValue] = Field(
        min_length=MINIMUM_SWEEP_VALUES,
        max_length=MAXIMUM_CONTENDERS,
        description="One contender per value, named after it.",
    )


class ExperimentSummaryView(ApiReadModel):
    experiment_id: str
    name: str
    status: str
    knowledge_base_id: str | None = None
    testset_name: str | None = None
    created_at: str


class ExperimentListing(ToolOutput):
    experiments: list[ExperimentSummaryView]
    urls: dict[str, str]
    experiments_url: str


class ExperimentSubmissionView(ApiReadModel):
    experiment_id: str
    status: str


class RunProgressView(ApiReadModel):
    total_runs: int
    finished_runs: int = 0


class ReportProgressView(ApiReadModel):
    status: str
    progress: RunProgressView


class ContenderLabel(ApiReadModel):
    contender_id: str
    number: int = 0
    name: str | None = None
    strategy: str
    index_id: str


class ExperimentState(ToolOutput):
    experiment_id: str
    name: str
    status: str
    contenders: list[ContenderLabel]
    report: JsonValue
    tracking_url: str
    results_url: str
    next_step: str | None


class ChunkView(ApiReadModel):
    concept_path: str
    heading_path: str | None = None
    text: str
    score: float


class TokenUsageView(ApiReadModel):
    cost_usd: float | None = None
    cost_is_estimated: bool = False


class ResultView(ApiReadModel):
    answer: str
    latency_ms: float
    latency_breakdown: dict[str, float] = Field(default_factory=dict[str, float])
    token_usage: TokenUsageView = TokenUsageView()
    chunks: list[ChunkView] = Field(default_factory=list[ChunkView])


class EvaluationView(ApiReadModel):
    passed: bool
    reference_metrics: dict[str, float | None] = Field(default_factory=dict[str, float | None])
    reference_free_metrics: dict[str, float | None] = Field(default_factory=dict[str, float | None])
    metric_reasons: dict[str, str] = Field(default_factory=dict[str, str])
    custom_metrics: dict[str, float | None] = Field(default_factory=dict[str, float | None])
    custom_metric_reasons: dict[str, str] = Field(default_factory=dict[str, str])
    custom_metric_errors: dict[str, str] = Field(default_factory=dict[str, str])


class RunView(ApiReadModel):
    contender_id: str
    status: str
    error: str | None = None
    evaluation: EvaluationView | None = None
    evaluation_error: str | None = None
    result: ResultView | None = None


class CaseView(ApiReadModel):
    case_id: str
    question: str
    expected_answer: str


class CaseResultView(ApiReadModel):
    case: CaseView
    category: str | None = None
    runs: list[RunView]


class ExperimentPayload(ApiReadModel):
    experiment_id: str
    name: str
    status: str
    contenders: list[ContenderLabel]
    baseline_contender_id: str | None = None
    correctness_judge_configured: bool
    cases: list[CaseResultView]


class CaseRow(ToolOutput):
    case_id: str
    question: str
    category: str | None
    verdicts: dict[str, RunVerdict]
    qualities: dict[str, float | None]


class CasePage(ToolOutput):
    rows: list[CaseRow]
    total: int
    offset: int
    next_offset: int | None
    questions_url: str


class PassageView(ToolOutput):
    source_path: str
    heading_path: str | None
    score: float
    text: str
    truncated: bool


class ContenderAnswer(ToolOutput):
    contender_id: str
    verdict: RunVerdict
    quality: float | None
    answer: str | None
    error: str | None
    judge_scores: dict[str, float | None]
    evaluator_scores: dict[str, float | None] = Field(
        description="The score of each custom evaluator, by custom:<evaluator_id>. None when the "
        "evaluator does not apply or its call failed: metric_reasons says which."
    )
    metric_reasons: dict[str, str]
    passages: list[PassageView]
    latency_ms: float | None
    stage_latency_ms: dict[str, float]
    cost_usd: float | None
    cost_is_estimated: bool = Field(
        default=False,
        description="True when a subscription covers the tokens, so cost_usd is their API price "
        "and the user did not pay it.",
    )


class CaseDetail(ToolOutput):
    case_id: str
    question: str
    expected_answer: str
    category: str | None
    answers: list[ContenderAnswer]
    ui_url: str
