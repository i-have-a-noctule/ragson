import functools
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Final, override
from uuid import uuid4

import mcp.types as mt
from fastmcp import Context
from fastmcp.exceptions import ToolError
from fastmcp.server.middleware import CallNext, Middleware, MiddlewareContext
from fastmcp.tools.base import ToolResult
from fastmcp_tasks.models import CreateTaskResult

from ragson_cli.mcp.client_activity import client_info_of_context
from ragson_cli.mcp.job_reports import JOB_FAILED
from ragson_cli.mcp.schemas.jobs import JobReport
from ragson_cli.mcp.schemas.tool_activity import (
    JobProgress,
    JobWaitReport,
    ToolCallReport,
)
from ragson_cli.mcp.services import services_of
from ragson_cli.mcp.tool_records import is_running_job, job_records_of, records_of

UNKNOWN_CLIENT_NAME: Final = "MCP client"
STOPPED_CALL_ERROR: Final = "The call stopped before it finished."
FAILED_JOB_ERROR: Final = "The job failed."
# The server cuts it to the same length; a shorter body travels faster.
MAXIMUM_ERROR_CHARACTERS: Final = 300
# FastMCP passes the context of a tool by the name of its parameter.
CONTEXT_PARAMETER: Final = "ctx"


class ToolActivityMiddleware(Middleware):
    """Reports the start and the end of each tool call; a call that runs as an MCP task waits."""

    @override
    async def on_call_tool(
        self,
        context: MiddlewareContext[mt.CallToolRequestParams],
        call_next: CallNext[mt.CallToolRequestParams, ToolResult],
    ) -> ToolResult:
        fastmcp_context = context.fastmcp_context
        if fastmcp_context is None:
            return await call_next(context)
        reporter = services_of(fastmcp_context).activity
        running = _running_report(context)
        reporter.send_call(running)
        outcome: ToolResult | CreateTaskResult | None = None
        error = STOPPED_CALL_ERROR
        try:
            outcome = await call_next(context)
            return outcome
        except ToolError as tool_error:
            error = str(tool_error)
            raise
        finally:
            reporter.send_call(_ended_report(running, context, outcome, error=error))


def report_job_wait(context: Context, report: JobReport) -> None:
    """From an MCP task worker: the job its call waits on, its progress, and its end."""
    task_id = context.task_id
    if task_id is None:
        return
    services_of(context).activity.send_job(
        JobWaitReport(
            task_id=task_id,
            records=job_records_of(
                kind=report.kind,
                job_id=report.job_id,
                knowledge_base_id=report.knowledge_base_id,
                testset_id=report.testset_id,
            ),
            progress=_progress_of(report),
            is_finished=report.is_finished,
            error=_job_error_of(report),
        )
    )


def reports_task_failure[**ToolParameters, ToolOutputT](
    tool: Callable[ToolParameters, Awaitable[ToolOutputT]],
) -> Callable[ToolParameters, Awaitable[ToolOutputT]]:
    """For a tool that can run as an MCP task: its body then runs in the task worker, outside
    the middleware, so a failure there ends the job of its waiting call."""

    @functools.wraps(tool)
    async def reporting_tool(
        *args: ToolParameters.args, **kwargs: ToolParameters.kwargs
    ) -> ToolOutputT:
        context = kwargs.get(CONTEXT_PARAMETER)
        if not isinstance(context, Context) or context.task_id is None:
            return await tool(*args, **kwargs)
        has_returned = False
        error = STOPPED_CALL_ERROR
        try:
            outcome = await tool(*args, **kwargs)
            has_returned = True
            return outcome
        except ToolError as tool_error:
            error = str(tool_error)
            raise
        finally:
            if not has_returned:
                _report_task_failure(context, context.task_id, error)

    return reporting_tool


def _report_task_failure(context: Context, task_id: str, error: str) -> None:
    services_of(context).activity.send_job(
        JobWaitReport(
            task_id=task_id,
            records=(),
            progress=None,
            is_finished=True,
            error=error[:MAXIMUM_ERROR_CHARACTERS],
        )
    )


def _running_report(context: MiddlewareContext[mt.CallToolRequestParams]) -> ToolCallReport:
    client_info = client_info_of_context(context)
    return ToolCallReport(
        call_id=uuid4().hex,
        client_name=client_info.name if client_info is not None else UNKNOWN_CLIENT_NAME,
        client_version=client_info.version if client_info is not None else None,
        tool=context.message.name,
        state="running",
        started_at=datetime.now(UTC),
        ended_at=None,
        task_id=None,
        records=records_of(context.message.arguments, None),
        error=None,
        checked_running_job=False,
    )


def _ended_report(
    running: ToolCallReport,
    context: MiddlewareContext[mt.CallToolRequestParams],
    outcome: ToolResult | CreateTaskResult | None,
    *,
    error: str,
) -> ToolCallReport:
    if isinstance(outcome, CreateTaskResult):
        return running.model_copy(update={"state": "waiting", "task_id": outcome.task_id})
    if outcome is None:
        return running.model_copy(
            update={
                "state": "failed",
                "ended_at": datetime.now(UTC),
                "error": error[:MAXIMUM_ERROR_CHARACTERS],
            }
        )
    return running.model_copy(
        update={
            "state": "done",
            "ended_at": datetime.now(UTC),
            "records": records_of(context.message.arguments, outcome.structured_content),
            "checked_running_job": is_running_job(outcome.structured_content),
        }
    )


def _progress_of(report: JobReport) -> JobProgress | None:
    if report.progress is None:
        return None
    return JobProgress(
        done=report.progress.done, total=report.progress.total, step=report.progress.step
    )


def _job_error_of(report: JobReport) -> str | None:
    if report.error is not None:
        return report.error[:MAXIMUM_ERROR_CHARACTERS]
    return FAILED_JOB_ERROR if report.status == JOB_FAILED else None
