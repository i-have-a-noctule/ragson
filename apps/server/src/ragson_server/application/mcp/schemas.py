from datetime import datetime
from typing import Literal

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.mcp.schemas import McpToolEffect

McpServerState = Literal["running", "unreachable"]
McpClientActivity = Literal["active", "seen"]
AgentStep = Literal["pending", "connected", "skipped"]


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
