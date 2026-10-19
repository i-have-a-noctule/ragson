from datetime import datetime
from enum import StrEnum
from typing import Literal

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.strategies.schemas import StrategyName

MAXIMUM_HISTORY_PAGE_SIZE = 200

ExecutionKind = Literal["batch", "evaluation", "single"]
ExecutionStatus = Literal["pending", "running", "completed", "failed"]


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
    strategies: tuple[StrategyName, ...]
    status: ExperimentStatus
    created_at: datetime
    finished_at: datetime | None = None


class StoredExperiment(FrozenModel):
    summary: ExperimentSummary
    payload_json: str
