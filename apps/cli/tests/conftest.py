import json
from collections.abc import Callable
from dataclasses import dataclass, field

import httpx
import pytest
from fastmcp import Client

from ragson_cli.mcp.server import build_server
from ragson_cli.settings import AgentSettings

Responder = Callable[[httpx.Request], httpx.Response]
# The MCP server reports every tool call here; the tests read those reports apart.
ACTIVITY_PATH_PREFIX = "/mcp/activity/"


@dataclass
class FakeRagsonApi:
    routes: dict[tuple[str, str], Responder] = field(default_factory=dict)
    requests: list[httpx.Request] = field(default_factory=list)
    activity_reports: list[httpx.Request] = field(default_factory=list)

    def answer(self, method: str, path: str, body: object, status_code: int = 200) -> None:
        self.routes[(method, path)] = lambda _: httpx.Response(status_code, json=body)

    def handle(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/api")
        if path.startswith(ACTIVITY_PATH_PREFIX):
            self.activity_reports.append(request)
            return httpx.Response(204)
        self.requests.append(request)
        responder = self.routes.get((request.method, path))
        if responder is None:
            return httpx.Response(
                404, json={"detail": f"no fake route for {request.method} {path}"}
            )
        return responder(request)

    def sent(self, method: str, path: str) -> list[httpx.Request]:
        return [
            request
            for request in self.requests
            if request.method == method and request.url.path.removeprefix("/api") == path
        ]

    def json_sent(self, method: str, path: str) -> object:
        return json.loads(self.sent(method, path)[-1].content)

    def answer_ready_status(self) -> None:
        """Answer the reads of get_status for a ready install."""
        self.answer(
            "GET",
            "/health",
            {
                "status": "ok",
                "vector_store": True,
                "database": True,
                "lexical_store": True,
                "knowledge_bases": "ready",
            },
        )
        self.answer("GET", "/auth/session", {"setup_required": False, "signed_in": True})
        self.answer("GET", "/providers/defaults", {"sources": {"llm": "connection"}})
        self.answer("GET", "/infrastructure/defaults", {"active": {}})
        self.answer("GET", "/experiments/execution-defaults", {"max_concurrent_runs": 4})


@pytest.fixture
def fake_api() -> FakeRagsonApi:
    return FakeRagsonApi()


@pytest.fixture
def inbox_directory(tmp_path):
    directory = tmp_path / "inbox"
    directory.mkdir()
    return directory


@pytest.fixture
def agent_settings(inbox_directory) -> AgentSettings:
    return AgentSettings.model_validate(
        {
            "ADMIN_API_TOKEN": "secret",
            "web_url": "http://ui.test",
            "inbox_directory": inbox_directory,
            "data_directory": inbox_directory.parent,
            "job_poll_seconds": 0.01,
        }
    )


@pytest.fixture
def mcp_client(fake_api, agent_settings) -> Client:
    """A client on the 2026-07-28 revision: it runs every long job as an MCP task."""
    server = build_server(agent_settings, transport=httpx.MockTransport(fake_api.handle))
    return Client(server)


@pytest.fixture
def legacy_client(fake_api, agent_settings) -> Client:
    """A client on a revision before tasks: a long job returns at once."""
    server = build_server(agent_settings, transport=httpx.MockTransport(fake_api.handle))
    return Client(server, mode="legacy")
