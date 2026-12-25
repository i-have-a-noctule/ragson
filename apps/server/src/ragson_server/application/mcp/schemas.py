from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, Field

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.mcp.schemas import McpToolEffect

McpServerState = Literal["running", "unreachable"]
McpClientActivity = Literal["active", "seen"]
AgentStep = Literal["pending", "connected", "skipped"]
AgentCallState = Literal["running", "waiting", "done", "failed"]
ActivityRecordKind = Literal[
    "knowledge_base", "index", "testset", "testset_generation", "experiment", "evaluator"
]

MAXIMUM_ERROR_CHARACTERS = 300
MAXIMUM_NAME_CHARACTERS = 200
MAXIMUM_RECORDS_PER_CALL = 20


def _cut_error(error: str) -> str:
    return error[:MAXIMUM_ERROR_CHARACTERS]


ShortText = Annotated[str, Field(min_length=1, max_length=MAXIMUM_NAME_CHARACTERS)]
CallError = Annotated[str, AfterValidator(_cut_error)] | None


class McpToolStatus(FrozenModel):
    name: str
    description: str
    effect: McpToolEffect


class McpClientStatus(FrozenModel):
    client_name: str
    client_version: str | None
    first_seen_at: datetime
    last_seen_at: datetime
    activity: McpClientActivity


class McpStatus(FrozenModel):
    server_state: McpServerState
    mcp_url: str
    server_version: str | None
    started_at: datetime | None
    tools: tuple[McpToolStatus, ...]
    clients: tuple[McpClientStatus, ...]
    agent_step: AgentStep
    active_window_minutes: int
    checked_at: datetime


class RecordReference(FrozenModel):
    kind: ActivityRecordKind
    record_id: ShortText


class RecordMention(FrozenModel):
    kind: ActivityRecordKind
    record_id: str
    name: str | None


class JobProgress(FrozenModel):
    done: int = Field(ge=0)
    total: int | None = Field(ge=0)
    step: str | None


class ToolCallReport(FrozenModel):
    """Sent by the MCP server when a tool call starts and when it ends."""

    call_id: ShortText
    client_name: ShortText
    client_version: str | None
    tool: ShortText
    state: AgentCallState
    started_at: AwareDatetime
    ended_at: AwareDatetime | None
    task_id: str | None = Field(
        description="The MCP task that runs the call, when it waits on one."
    )
    records: tuple[RecordReference, ...] = Field(max_length=MAXIMUM_RECORDS_PER_CALL)
    error: CallError
    checked_running_job: bool = Field(
        description="True when the call read a job that was still at work."
    )


class JobWaitReport(FrozenModel):
    """Sent by the MCP task worker at each progress step of the job its call waits on."""

    task_id: ShortText
    records: tuple[RecordReference, ...] = Field(max_length=MAXIMUM_RECORDS_PER_CALL)
    progress: JobProgress | None
    is_finished: bool
    error: CallError


class AgentCall(FrozenModel):
    call_id: str
    tool: str
    state: AgentCallState
    started_at: datetime
    ended_at: datetime | None
    records: tuple[RecordMention, ...]
    progress: JobProgress | None
    error: str | None
    waited_on_job: bool = Field(description="True once the MCP task of the call reported its job.")
    checked_running_job: bool


class StoredCall(FrozenModel):
    call: AgentCall
    client_name: str
    client_version: str | None
    task_id: str | None
    updated_at: datetime


class EarlyJobReport(FrozenModel):
    report: JobWaitReport
    records: tuple[RecordMention, ...]
    received_at: datetime


class AgentWork(FrozenModel):
    client_name: str
    client_version: str | None
    calls: tuple[AgentCall, ...] = Field(description="Oldest first.")


class AgentActivity(FrozenModel):
    """The data of each event of the agent activity stream."""

    agents: tuple[AgentWork, ...] = Field(description="The agent of the latest call first.")
    sent_at: datetime
