from datetime import UTC, datetime, timedelta

from ragson_server.application.mcp.schemas import (
    McpClientActivity,
    McpClientStatus,
    McpStatus,
    McpToolStatus,
)
from ragson_server.infrastructure.app_database.base import McpClientStore
from ragson_server.infrastructure.app_database.schemas import McpClientRecord
from ragson_server.infrastructure.mcp.schemas import (
    McpServerStatusReport,
    ReportedMcpClient,
    ReportedMcpTool,
)
from ragson_server.infrastructure.mcp.status_client import McpStatusClient

ACTIVE_WINDOW = timedelta(minutes=15)
ACTIVE_WINDOW_MINUTES = int(ACTIVE_WINDOW.total_seconds() // 60)


class McpStatusService:
    def __init__(
        self,
        *,
        status_client: McpStatusClient,
        client_store: McpClientStore,
        fallback_mcp_url: str,
    ) -> None:
        self._status_client = status_client
        self._client_store = client_store
        self._fallback_mcp_url = fallback_mcp_url

    async def status(self) -> McpStatus:
        checked_at = datetime.now(UTC)
        report = await self._status_client.read()
        if report is not None:
            await self._client_store.record([_client_record(client) for client in report.clients])
        known_clients = sorted(
            await self._client_store.list_all(),
            key=lambda client: client.last_seen_at,
            reverse=True,
        )
        clients = tuple(_client_status(client, checked_at=checked_at) for client in known_clients)
        if report is None:
            return _unreachable_status(
                clients, mcp_url=self._fallback_mcp_url, checked_at=checked_at
            )
        return _running_status(report, clients, checked_at=checked_at)


def _running_status(
    report: McpServerStatusReport, clients: tuple[McpClientStatus, ...], *, checked_at: datetime
) -> McpStatus:
    return McpStatus(
        server_state="running",
        mcp_url=report.mcp_url,
        server_version=report.server_version,
        started_at=report.started_at,
        tools=tuple(_tool_status(tool) for tool in report.tools),
        clients=clients,
        active_window_minutes=ACTIVE_WINDOW_MINUTES,
        checked_at=checked_at,
    )


def _unreachable_status(
    clients: tuple[McpClientStatus, ...], *, mcp_url: str, checked_at: datetime
) -> McpStatus:
    return McpStatus(
        server_state="unreachable",
        mcp_url=mcp_url,
        server_version=None,
        started_at=None,
        tools=(),
        clients=clients,
        active_window_minutes=ACTIVE_WINDOW_MINUTES,
        checked_at=checked_at,
    )


def _client_record(client: ReportedMcpClient) -> McpClientRecord:
    return McpClientRecord(
        client_name=client.client_name,
        client_version=client.client_version,
        first_seen_at=client.first_seen_at,
        last_seen_at=client.last_seen_at,
    )


def _tool_status(tool: ReportedMcpTool) -> McpToolStatus:
    return McpToolStatus(name=tool.name, description=tool.description, effect=tool.effect)


def activity_of(last_seen_at: datetime, *, checked_at: datetime) -> McpClientActivity:
    return "active" if checked_at - last_seen_at <= ACTIVE_WINDOW else "seen"


def _client_status(client: McpClientRecord, *, checked_at: datetime) -> McpClientStatus:
    return McpClientStatus(
        client_name=client.client_name,
        client_version=client.client_version,
        first_seen_at=client.first_seen_at,
        last_seen_at=client.last_seen_at,
        activity=activity_of(client.last_seen_at, checked_at=checked_at),
    )
