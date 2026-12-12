from datetime import datetime
from typing import Literal

from ragson_sdk.core.schemas import FrozenModel

McpToolEffect = Literal["read_only", "creates", "changes", "destructive"]


class ReportedMcpTool(FrozenModel):
    name: str
    description: str
    effect: McpToolEffect


class ReportedMcpClient(FrozenModel):
    client_name: str
    client_version: str | None
    first_seen_at: datetime
    last_seen_at: datetime


class McpServerStatusReport(FrozenModel):
    server_name: str
    server_version: str
    mcp_url: str
    started_at: datetime
    tools: tuple[ReportedMcpTool, ...]
    clients: tuple[ReportedMcpClient, ...]
