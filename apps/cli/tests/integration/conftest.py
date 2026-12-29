from collections.abc import AsyncIterator, Callable, Mapping
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from fastmcp import Client

from ragson_cli.mcp.server import build_server
from ragson_cli.settings import AgentSettings
from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until

WEB_URL = "http://ragson.test"
# Most coding agents have no support for MCP tasks, and this mode never asks for one.
PLAIN_CLIENT = "legacy"
AgentFactory = Callable[..., AbstractAsyncContextManager["Agent"]]


class Agent:
    """Calls the tools of the MCP server as a coding agent does."""

    def __init__(self, client: Client[Any], *, inbox: Path) -> None:
        self.client = client
        self._inbox = inbox

    async def call(self, tool: str, **arguments: Any) -> dict[str, Any]:
        content = (await self.client.call_tool(tool, arguments)).structured_content
        assert content is not None
        return content["result"] if content.keys() == {"result"} else content

    async def finished(self, tool: str, **arguments: Any) -> dict[str, Any]:
        """Reads a job with its read tool until the job ends."""
        answers: list[dict[str, Any]] = []

        async def has_ended() -> bool:
            answers.append(await self.call(tool, **arguments))
            return answers[-1]["status"] not in {"pending", "running", "building"}

        await wait_until(has_ended, waits_for=f"the job that {tool} reads")
        return answers[-1]

    async def publish(self, knowledge_base_id: str, files: Mapping[str, str]) -> dict[str, Any]:
        """Uploads files from the inbox and publishes them, with no index."""
        for name, text in files.items():
            (self._inbox / name).write_text(text, encoding="utf-8")

        async def is_reviewed() -> bool:
            detail = await self.call("get_knowledge_base", knowledge_base_id=knowledge_base_id)
            return detail["draft"]["status"] == "ready"

        await self.call(
            "upload_documents",
            knowledge_base_id=knowledge_base_id,
            source={"kind": "new", "inbox_paths": list(files)},
        )
        await wait_until(is_reviewed, waits_for="the draft")
        return await self.call(
            "upload_documents", knowledge_base_id=knowledge_base_id, action="publish"
        )

    async def build_index(self, knowledge_base_id: str) -> dict[str, Any]:
        """Builds the first index and returns it as get_knowledge_base lists it."""
        await self.call(
            "build_index", knowledge_base_id=knowledge_base_id, chunking={"chunker": "recursive"}
        )
        found: list[dict[str, Any]] = []

        async def is_ready() -> bool:
            detail = await self.call("get_knowledge_base", knowledge_base_id=knowledge_base_id)
            found[:] = detail["indexes"]
            return [index["status"] for index in found] == ["ready"]

        await wait_until(is_ready, waits_for="the index")
        return found[0]


@pytest.fixture
def server(running_server: RunningServer) -> RunningServer:
    return running_server


@pytest.fixture
def agent_of(tmp_path: Path) -> AgentFactory:
    """Opens an agent on one server. Its inbox is `tmp_path`."""

    @asynccontextmanager
    async def open_agent(
        server: RunningServer, *, mode: str = PLAIN_CLIENT
    ) -> AsyncIterator[Agent]:
        settings = AgentSettings.model_validate(
            {
                "ADMIN_API_TOKEN": server.admin_token,
                "RAGSON_API_URL": server.base_url,
                "web_url": WEB_URL,
                "inbox_directory": tmp_path,
                "job_poll_seconds": 0.2,
            }
        )
        async with Client(build_server(settings), mode=mode) as client:
            yield Agent(client, inbox=tmp_path)

    return open_agent


@pytest.fixture
async def agent(agent_of: AgentFactory, server: RunningServer) -> AsyncIterator[Agent]:
    async with agent_of(server) as opened:
        yield opened


@pytest.fixture
async def agent_with_tasks(agent_of: AgentFactory, server: RunningServer) -> AsyncIterator[Agent]:
    async with agent_of(server, mode="auto") as opened:
        yield opened
