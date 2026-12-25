import asyncio
from collections.abc import Awaitable, Callable
from typing import Final

from fastmcp import Context
from fastmcp.utilities.tasks import TaskConfig

from ragson_cli.mcp.schemas.jobs import JobReport
from ragson_cli.mcp.tool_activity import report_job_wait

# A call outside a task runs in the request and returns the job at once; a client that
# supports MCP tasks can ask for one and get the finished job.
LONG_JOB_TASK: Final = TaskConfig(mode="optional")


async def finished_in_task(
    ctx: Context,
    started: JobReport,
    read_job: Callable[[], Awaitable[JobReport]],
    *,
    poll_interval_seconds: float,
) -> JobReport:
    """In an MCP task, wait for the job and report its progress; else return it as started."""
    if not ctx.is_background_task:
        return started
    report = started
    await _report_progress(ctx, report)
    while not report.is_finished:
        await asyncio.sleep(poll_interval_seconds)
        report = await read_job()
        await _report_progress(ctx, report)
    return report


async def _report_progress(ctx: Context, report: JobReport) -> None:
    report_job_wait(ctx, report)
    message = f"{report.kind} {report.job_id}: {report.status}"
    if report.progress is None:
        await ctx.report_progress(0, message=message)
        return
    await ctx.report_progress(
        report.progress.done,
        report.progress.total,
        message=f"{message}, {report.progress.step}",
    )
