import asyncio
from contextlib import suppress
from typing import Final

from ragson_cli.api_client import RagsonApi
from ragson_cli.errors import RagsonAgentError
from ragson_cli.mcp.schemas.tool_activity import (
    ActivityReportModel,
    JobWaitReport,
    ToolCallReport,
)

CALLS_PATH: Final = "/mcp/activity/calls"
JOBS_PATH: Final = "/mcp/activity/jobs"


class ActivityReporter:
    """Sends the activity of the agents to the server in the background, so a slow or stopped
    server never delays or fails a tool call."""

    def __init__(self, *, api: RagsonApi) -> None:
        self._api = api
        self._pending: set[asyncio.Task[None]] = set()

    def send_call(self, report: ToolCallReport) -> None:
        self._start(CALLS_PATH, report)

    def send_job(self, report: JobWaitReport) -> None:
        self._start(JOBS_PATH, report)

    async def finish(self) -> None:
        """Waits for the reports still on their way, before the API client closes. A report never
        fails the shutdown of the server."""
        await asyncio.gather(*self._pending, return_exceptions=True)

    def _start(self, path: str, report: ActivityReportModel) -> None:
        sending = asyncio.create_task(self._post(path, report))
        self._pending.add(sending)
        sending.add_done_callback(self._pending.discard)

    async def _post(self, path: str, report: ActivityReportModel) -> None:
        with suppress(RagsonAgentError):
            await self._api.post(path, json=report.model_dump(mode="json"))
