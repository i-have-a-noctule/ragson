from datetime import UTC, datetime
from importlib.metadata import version

from fastmcp import FastMCP
from fastmcp.tools import Tool
from mcp.types import ToolAnnotations
from starlette.requests import Request
from starlette.responses import JSONResponse

from ragson_agent.mcp.client_activity import ClientActivity
from ragson_agent.mcp.schemas.server_status import ServerStatusReport, ToolEffect, ToolReport
from ragson_agent.settings import AgentSettings

STATUS_PATH = "/status"
PACKAGE_NAME = "ragson-agent"


def register_status_route(
    mcp: FastMCP, *, server_name: str, settings: AgentSettings, activity: ClientActivity
) -> None:
    started_at = datetime.now(UTC)
    server_version = version(PACKAGE_NAME)

    @mcp.custom_route(STATUS_PATH, methods=["GET"])
    async def status(_request: Request) -> JSONResponse:
        tools = await mcp.list_tools(run_middleware=False)
        report = ServerStatusReport(
            server_name=server_name,
            server_version=server_version,
            mcp_url=settings.mcp_url,
            started_at=started_at,
            tools=tuple(_tool_report(tool) for tool in tools),
            clients=activity.clients(),
        )
        return JSONResponse(report.model_dump(mode="json"))


def _tool_report(tool: Tool) -> ToolReport:
    return ToolReport(
        name=tool.name,
        description=summary_of(tool.description),
        effect=effect_of(tool.annotations),
    )


def summary_of(description: str | None) -> str:
    first_paragraph = (description or "").strip().split("\n\n")[0]
    return " ".join(first_paragraph.split())


def effect_of(annotations: ToolAnnotations | None) -> ToolEffect:
    if annotations is None:
        return "destructive"
    if annotations.read_only_hint:
        return "read_only"
    if annotations.destructive_hint is not False:
        return "destructive"
    if annotations.idempotent_hint:
        return "changes"
    return "creates"
