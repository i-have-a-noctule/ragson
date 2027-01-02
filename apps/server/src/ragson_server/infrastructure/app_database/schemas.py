from datetime import datetime
from enum import StrEnum
from typing import Literal, Self, get_args

from pydantic import AliasChoices, Field, field_validator, model_validator

from ragson_sdk.chunking.schemas import ChunkingConfig
from ragson_sdk.core.schemas import MAXIMUM_QUESTION_CHARACTERS, FrozenModel, ModelUsage
from ragson_sdk.entity_graphs.schemas import ChunkExtraction
from ragson_sdk.evaluation.schemas import JudgePrompt
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.strategies.schemas import RETIRED_STRATEGY_NAMES, StrategyName

MAXIMUM_TESTSET_CASES = 3000
MAXIMUM_TESTSET_NAME_LENGTH = 120
MAXIMUM_TESTSET_DESCRIPTION_LENGTH = 2000
MAXIMUM_CATEGORY_LENGTH = 80
MAXIMUM_CASE_ID_LENGTH = 64
MAXIMUM_TESTSET_PAGE_SIZE = 200
MAXIMUM_PLAN_SUMMARY_LENGTH = 800
MAXIMUM_QUOTA_RATIONALE_LENGTH = 400

TestsetSource = Literal["user", "seed", "generated", "benchmark"]
TESTSET_SOURCES: tuple[TestsetSource, ...] = get_args(TestsetSource)


# Testsets were called datasets: saved experiments, legacy rows and old files keep the old keys.
TESTSET_ID_KEYS = AliasChoices("testset_id", "dataset_id")
TESTSET_NAME_KEYS = AliasChoices("testset_name", "dataset_name")


class AppDatabaseName(StrEnum):
    SQLITE = "sqlite"
    POSTGRES = "postgres"


ExperimentStatus = Literal["pending", "running", "completed", "failed", "cancelled"]


class ExperimentSummary(FrozenModel):
    experiment_id: str
    name: str
    testset_id: str
    testset_name: str | None = None
    knowledge_base_id: str | None = None
    strategies: tuple[StrategyName, ...]
    contender_names: tuple[str, ...] = ()

    status: ExperimentStatus
    created_at: datetime
    finished_at: datetime | None = None

    @field_validator("strategies", mode="before")
    @classmethod
    def without_retired_strategies(cls, strategies: object) -> object:
        if not isinstance(strategies, list | tuple):
            return strategies
        return [strategy for strategy in strategies if strategy not in RETIRED_STRATEGY_NAMES]


class StoredRun(FrozenModel):
    case_position: int = Field(ge=0)
    run_position: int = Field(ge=0)
    payload_json: str


class StoredExperiment(FrozenModel):
    """The payload names every run; `runs` holds the full text of the runs that have one.

    A save replaces every stored run, unless `holds_only_changed_runs` keeps the others.
    """

    summary: ExperimentSummary
    payload_json: str
    runs: tuple[StoredRun, ...] = ()
    holds_only_changed_runs: bool = False


class QueryType(StrEnum):
    SINGLE_HOP_FACT = "single_hop_fact"
    EXACT_TERM = "exact_term"
    PARAPHRASE = "paraphrase"
    MULTI_HOP = "multi_hop"
    COMPARATIVE = "comparative"
    ABSTRACT = "abstract"
    TRUST_TRAP = "trust_trap"
    IMAGE = "image"
    UNANSWERABLE = "unanswerable"


class TestsetDepth(StrEnum):
    QUICK = "quick"
    BALANCED = "balanced"
    EXTENSIVE = "extensive"


class QueryTypeQuota(FrozenModel):
    query_type: QueryType
    count: int = Field(ge=0)
    rationale: str = Field(default="", max_length=MAXIMUM_QUOTA_RATIONALE_LENGTH)
    focus_concept_paths: tuple[str, ...] = ()


class TestPlan(FrozenModel):
    __test__ = False

    summary: str = Field(max_length=MAXIMUM_PLAN_SUMMARY_LENGTH)
    quotas: tuple[QueryTypeQuota, ...]


class TestsetGenerationSummary(FrozenModel):
    connection_id: str
    model: str
    plan: TestPlan
    cases_kept: int = Field(ge=0)
    cases_dropped: int = Field(ge=0)
    usage: ModelUsage = ModelUsage()
    generated_at: datetime
    depth: TestsetDepth | None = None
    images_skipped_reason: str | None = None


class TestsetCase(FrozenModel):
    case_id: str = Field(min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()
    # The page of the first expected source that holds the answer, from 1.
    source_page: int | None = Field(default=None, ge=1)


class Testset(FrozenModel):
    testset_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_TESTSET_DESCRIPTION_LENGTH)
    source: TestsetSource
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[TestsetCase, ...] = Field(default=(), max_length=MAXIMUM_TESTSET_CASES)
    generation: TestsetGenerationSummary | None = None
    created_at: datetime
    updated_at: datetime

    @field_validator("knowledge_base_ids")
    @classmethod
    def _sorted_unique_knowledge_base_ids(
        cls, knowledge_base_ids: tuple[str, ...]
    ) -> tuple[str, ...]:
        return tuple(sorted(set(knowledge_base_ids)))

    @model_validator(mode="after")
    def _case_ids_are_unique(self) -> Self:
        case_ids = [case.case_id for case in self.cases]
        has_duplicate_case_ids = len(case_ids) != len(set(case_ids))
        if has_duplicate_case_ids:
            raise ValueError("case ids must be unique within a testset")
        return self


class TestsetSummary(FrozenModel):
    testset_id: str
    name: str
    description: str
    source: TestsetSource
    knowledge_base_ids: tuple[str, ...]
    case_count: int = Field(ge=0)
    created_at: datetime
    updated_at: datetime


class TestsetSummaryQuery(FrozenModel):
    knowledge_base_id: str | None = None
    limit: int = Field(default=MAXIMUM_TESTSET_PAGE_SIZE, gt=0, le=MAXIMUM_TESTSET_PAGE_SIZE)


class LegacyEvaluationDataset(FrozenModel):
    testset_id: str = Field(min_length=1, validation_alias=TESTSET_ID_KEYS)
    knowledge_base_id: str = Field(min_length=1)
    cases: tuple[TestsetCase, ...]


class PendingIndexBuild(FrozenModel):
    knowledge_base_id: str
    index_id: str
    embedding_model: str
    embedding_connection_id: str
    chunking: ChunkingConfig
    options: IndexOptions = IndexOptions()
    started_at: datetime


class PendingTestsetGeneration(FrozenModel):
    """A testset generation that has not settled, so the next boot can continue it."""

    __test__ = False

    generation_id: str
    knowledge_base_id: str
    depth: TestsetDepth
    name: str | None
    language_model_connection_id: str
    language_model: str
    case_count: int
    started_at: datetime


class McpClientRecord(FrozenModel):
    client_name: str
    client_version: str | None
    first_seen_at: datetime
    last_seen_at: datetime


class AppSettingName(StrEnum):
    MODEL_CALL_ATTEMPTS = "model_call_attempts"
    DEFAULT_TEMPERATURES = "default_temperatures"
    AGENT_STEP_SKIPPED = "agent_step_skipped"
    SEEDED_TESTSET_IDS = "seeded_testset_ids"


class AppSettingRecord(FrozenModel):
    name: AppSettingName
    value: str
    updated_at: datetime


class DefaultIndexRecord(FrozenModel):
    knowledge_base_id: str
    vector_store_connection_id: str
    embedding_model: str
    updated_at: datetime


class SavedPromptRecord(FrozenModel):
    prompt_id: str
    name: str
    description: str
    text: str
    created_at: datetime
    updated_at: datetime


class SavedEvaluatorRecord(FrozenModel):
    evaluator_id: str
    name: str
    description: str
    instruction: str
    pass_criterion: str
    fail_criterion: str
    created_at: datetime
    updated_at: datetime


class SavedJudgePromptRecord(FrozenModel):
    prompt: JudgePrompt
    updated_at: datetime


class SavedExtraction(FrozenModel):
    """The entities and facts of one chunk, and who found them: a model name or "agent"."""

    extractor: str
    extraction: ChunkExtraction


class EntityGraphRecord(FrozenModel):
    graph_id: str
    knowledge_base_id: str
    index_id: str
    embedding_model: str
    vector_store_connection_id: str
    graph_store_connection_id: str | None
    # The version of the index that the graph was built from; none while the graph is incomplete.
    index_version: str | None = None
    entities: int = 0
    facts: int = 0


class SavedChunkContext(FrozenModel):
    context_key: str
    context: str
