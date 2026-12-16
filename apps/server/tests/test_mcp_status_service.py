from datetime import UTC, datetime, timedelta
from typing import override

import httpx

from ragson_server.application.mcp.service import McpStatusService, activity_of
from ragson_server.infrastructure.mcp.schemas import (
    McpServerStatusReport,
    ReportedMcpClient,
    ReportedMcpTool,
)
from ragson_server.infrastructure.mcp.status_client import McpStatusClient
from tests.conftest import connected_app_database

CHECKED_AT = datetime(2026, 12, 10, 12, tzinfo=UTC)
CLOSED_PORT_URL = "http://127.0.0.1:1"
PUBLIC_MCP_URL = "http://localhost:9876/mcp"


class ReportingStatusClient(McpStatusClient):
    def __init__(self, report: McpServerStatusReport | None) -> None:
        super().__init__(base_url=CLOSED_PORT_URL, http_client=httpx.AsyncClient())
        self._report = report

    @override
    async def read(self) -> McpServerStatusReport | None:
        return self._report


def _report(*clients: ReportedMcpClient) -> McpServerStatusReport:
    return McpServerStatusReport(
        server_name="ragson",
        server_version="0.1.0",
        mcp_url="http://localhost:8765/mcp",
        started_at=CHECKED_AT,
        tools=(ReportedMcpTool(name="get_status", description="Check", effect="read_only"),),
        clients=clients,
    )


def _reported_client(name: str, last_seen_at: datetime) -> ReportedMcpClient:
    return ReportedMcpClient(
        client_name=name,
        client_version="1.0",
        first_seen_at=last_seen_at,
        last_seen_at=last_seen_at,
    )


def test_a_call_inside_the_active_window_is_active_and_an_older_one_is_seen():
    assert activity_of(CHECKED_AT - timedelta(minutes=14), checked_at=CHECKED_AT) == "active"
    assert activity_of(CHECKED_AT - timedelta(minutes=16), checked_at=CHECKED_AT) == "seen"


async def test_known_clients_stay_listed_when_the_mcp_server_stops(tmp_path):
    app_database = connected_app_database(tmp_path / "rag.sqlite3")
    now = datetime.now(UTC)
    running = McpStatusService(
        status_client=ReportingStatusClient(
            _report(
                _reported_client("cursor-vscode", now - timedelta(days=2)),
                _reported_client("claude-code", now),
            )
        ),
        client_store=app_database.mcp_clients,
        setting_store=app_database.app_settings,
        fallback_mcp_url=PUBLIC_MCP_URL,
    )
    stopped = McpStatusService(
        status_client=ReportingStatusClient(None),
        client_store=app_database.mcp_clients,
        setting_store=app_database.app_settings,
        fallback_mcp_url=PUBLIC_MCP_URL,
    )

    running_status = await running.status()
    stopped_status = await stopped.status()

    assert running_status.server_state == "running"
    assert [tool.name for tool in running_status.tools] == ["get_status"]
    assert [(client.client_name, client.activity) for client in stopped_status.clients] == [
        ("claude-code", "active"),
        ("cursor-vscode", "seen"),
    ]
    assert stopped_status.server_state == "unreachable"
    assert stopped_status.mcp_url == PUBLIC_MCP_URL
    assert stopped_status.tools == ()


async def test_the_status_client_reads_a_closed_port_as_no_report():
    async with httpx.AsyncClient() as http_client:
        status_client = McpStatusClient(
            base_url=CLOSED_PORT_URL, http_client=http_client, timeout_seconds=0.5
        )

        assert await status_client.read() is None


async def test_a_skip_is_saved_until_an_agent_connects(tmp_path):
    def service(report: McpServerStatusReport | None) -> McpStatusService:
        app_database = connected_app_database(tmp_path / "rag.sqlite3")
        return McpStatusService(
            status_client=ReportingStatusClient(report),
            client_store=app_database.mcp_clients,
            setting_store=app_database.app_settings,
            fallback_mcp_url=PUBLIC_MCP_URL,
        )

    assert (await service(None).status()).agent_step == "pending"

    await service(None).skip_agent_step()
    assert (await service(_report()).status()).agent_step == "skipped"

    called = _report(_reported_client("claude-code", datetime.now(UTC)))
    assert (await service(called).status()).agent_step == "connected"
    assert (await service(None).status()).agent_step == "connected"
