from datetime import datetime
from enum import StrEnum
from typing import Literal, Self

from pydantic import Field, field_validator, model_validator

from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_sdk.strategies.schemas import StrategyName

MAXIMUM_HISTORY_PAGE_SIZE = 200
MAXIMUM_DATASET_CASES = 1000
MAXIMUM_DATASET_NAME_LENGTH = 120
MAXIMUM_DATASET_DESCRIPTION_LENGTH = 2000
MAXIMUM_CATEGORY_LENGTH = 80
MAXIMUM_CASE_ID_LENGTH = 64
MAXIMUM_DATASET_PAGE_SIZE = 200
MAXIMUM_PLAN_SUMMARY_LENGTH = 800
MAXIMUM_QUOTA_RATIONALE_LENGTH = 400

ExecutionKind = Literal["batch", "evaluation", "single"]
ExecutionStatus = Literal["pending", "running", "completed", "failed"]
DatasetSource = Literal["user", "seed", "generated"]


class AppDatabaseName(StrEnum):
    SQLITE = "sqlite"
    POSTGRES = "postgres"
    MONGODB = "mongodb"


class ExecutionSummary(FrozenModel):
    execution_id: str
    kind: ExecutionKind
    status: ExecutionStatus
    question: str
    knowledge_base_ids: tuple[str, ...]
    strategies: tuple[StrategyName, ...]
    index_ids: tuple[str, ...]
    run_count: int
    scored_count: int
    passed_count: int
    created_at: datetime
    finished_at: datetime | None = None


class ExecutionSummaryQuery(FrozenModel):
    limit: int = Field(gt=0, le=MAXIMUM_HISTORY_PAGE_SIZE)
    kind: ExecutionKind | None = None


class StoredExecution(FrozenModel):
    summary: ExecutionSummary
    payload_json: str


ExperimentStatus = Literal["pending", "running", "completed", "failed"]


class ExperimentSummary(FrozenModel):
    experiment_id: str
    name: str
    dataset_id: str
    dataset_name: str | None = None
    knowledge_base_id: str | None = None
    strategies: tuple[StrategyName, ...]
    status: ExperimentStatus
    created_at: datetime
    finished_at: datetime | None = None


class StoredExperiment(FrozenModel):
    summary: ExperimentSummary
    payload_json: str


class QueryType(StrEnum):
    SINGLE_HOP_FACT = "single_hop_fact"
    EXACT_TERM = "exact_term"
    PARAPHRASE = "paraphrase"
    MULTI_HOP = "multi_hop"
    COMPARATIVE = "comparative"
    ABSTRACT = "abstract"
    TRUST_TRAP = "trust_trap"
    UNANSWERABLE = "unanswerable"


class QueryTypeQuota(FrozenModel):
    query_type: QueryType
    count: int = Field(ge=0)
    rationale: str = Field(default="", max_length=MAXIMUM_QUOTA_RATIONALE_LENGTH)
    focus_concept_paths: tuple[str, ...] = ()


class TestPlan(FrozenModel):
    __test__ = False

    summary: str = Field(max_length=MAXIMUM_PLAN_SUMMARY_LENGTH)
    quotas: tuple[QueryTypeQuota, ...]


class DatasetGenerationSummary(FrozenModel):
    connection_id: str
    model: str
    plan: TestPlan
    cases_kept: int = Field(ge=0)
    cases_dropped: int = Field(ge=0)
    usage: ModelUsage = ModelUsage()
    generated_at: datetime


class DatasetCase(FrozenModel):
    case_id: str = Field(min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()


class Dataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)
    generation: DatasetGenerationSummary | None = None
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
            raise ValueError("case ids must be unique within a dataset")
        return self


class DatasetSummary(FrozenModel):
    dataset_id: str
    name: str
    description: str
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...]
    case_count: int = Field(ge=0)
    created_at: datetime
    updated_at: datetime


class DatasetSummaryQuery(FrozenModel):
    knowledge_base_id: str | None = None
    limit: int = Field(default=MAXIMUM_DATASET_PAGE_SIZE, gt=0, le=MAXIMUM_DATASET_PAGE_SIZE)


class LegacyEvaluationDataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    cases: tuple[DatasetCase, ...]
