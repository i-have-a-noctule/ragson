from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

ToolEffect = Literal["read_only", "creates", "changes", "destructive"]


class StatusReportModel(BaseModel):
    model_config = ConfigDict(frozen=True)


class ToolReport(StatusReportModel):
    name: str
    description: str
    effect: ToolEffect


class ClientReport(StatusReportModel):
    client_name: str
    client_version: str | None
    first_seen_at: datetime
    last_seen_at: datetime


class ServerStatusReport(StatusReportModel):
    server_name: str
    server_version: str
    mcp_url: str
    started_at: datetime
    tools: tuple[ToolReport, ...]
    clients: tuple[ClientReport, ...]
