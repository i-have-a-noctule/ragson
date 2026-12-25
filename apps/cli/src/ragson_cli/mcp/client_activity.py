from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any, override

import mcp.types as mt
from fastmcp.server.middleware import CallNext, Middleware, MiddlewareContext
from pydantic import ValidationError

from ragson_cli.mcp.schemas.server_status import ClientReport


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
        client_info = client_info_of_context(context)
        if client_info is not None:
            self._activity.record(client_name=client_info.name, client_version=client_info.version)
        return await call_next(context)


def client_info_of_context(
    context: MiddlewareContext[Any],
) -> mt.Implementation | None:
    fastmcp_context = context.fastmcp_context
    if fastmcp_context is None or fastmcp_context.request_context is None:
        return None
    return client_info_of(
        fastmcp_context.session.client_params, fastmcp_context.request_context.meta
    )


def client_info_of(
    client_params: mt.InitializeRequestParams | None, request_meta: Mapping[str, object] | None
) -> mt.Implementation | None:
    """The client of a request: from its initialize handshake, or, on revision 2026-07-28,
    which has no handshake, from the clientInfo that each request carries in its _meta."""
    if client_params is not None:
        return client_params.client_info
    meta_client_info = (request_meta or {}).get(mt.CLIENT_INFO_META_KEY)
    if meta_client_info is None:
        return None
    try:
        return mt.Implementation.model_validate(meta_client_info)
    except ValidationError:
        return None
