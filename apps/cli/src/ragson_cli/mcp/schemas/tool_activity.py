from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

# A copy of the activity reports of ragson_server.application.mcp.schemas: keep them in step.
AgentCallState = Literal["running", "waiting", "done", "failed"]
ActivityRecordKind = Literal[
    "knowledge_base", "index", "testset", "testset_generation", "experiment", "evaluator"
]


class ActivityReportModel(BaseModel):
    model_config = ConfigDict(frozen=True)


class RecordReference(ActivityReportModel):
    kind: ActivityRecordKind
    record_id: str


class JobProgress(ActivityReportModel):
    done: int
    total: int | None
    step: str | None


class ToolCallReport(ActivityReportModel):
    call_id: str
    client_name: str
    client_version: str | None
    tool: str
    state: AgentCallState
    started_at: datetime
    ended_at: datetime | None
    task_id: str | None
    records: tuple[RecordReference, ...]
    error: str | None
    checked_running_job: bool


class JobWaitReport(ActivityReportModel):
    task_id: str
    records: tuple[RecordReference, ...]
    progress: JobProgress | None
    is_finished: bool
    error: str | None
