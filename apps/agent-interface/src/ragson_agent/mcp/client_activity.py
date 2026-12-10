from datetime import UTC, datetime
from typing import Any, override

import mcp.types as mt
from fastmcp.server.middleware import CallNext, Middleware, MiddlewareContext

from ragson_agent.mcp.schemas.server_status import ClientReport


class ClientActivity:
    def __init__(self) -> None:
        self._clients: dict[str, ClientReport] = {}

    def record(self, *, client_name: str, client_version: str | None) -> None:
        now = datetime.now(UTC)
        previous_report = self._clients.get(client_name)
        self._clients[client_name] = ClientReport(
            client_name=client_name,
            client_version=client_version,
            first_seen_at=previous_report.first_seen_at if previous_report else now,
            last_seen_at=now,
        )

    def clients(self) -> tuple[ClientReport, ...]:
        return tuple(self._clients.values())


class ClientActivityMiddleware(Middleware):
    """Records the client of every request, so a long open session still moves last_seen_at."""

    def __init__(self, activity: ClientActivity) -> None:
        self._activity = activity

    @override
    async def on_request(
        self,
        context: MiddlewareContext[mt.Request[Any, Any]],
        call_next: CallNext[mt.Request[Any, Any], Any],
    ) -> Any:
        client_info = _client_info_of(context)
        if client_info is not None:
            self._activity.record(client_name=client_info.name, client_version=client_info.version)
        return await call_next(context)


def _client_info_of(context: MiddlewareContext[mt.Request[Any, Any]]) -> mt.Implementation | None:
    fastmcp_context = context.fastmcp_context
    if fastmcp_context is None or fastmcp_context.request_context is None:
        return None
    client_params = fastmcp_context.session.client_params
    return client_params.client_info if client_params is not None else None
