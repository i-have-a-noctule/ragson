from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, status
from fastapi.sse import EventSourceResponse, ServerSentEvent

from ragson_server.api.mcp.dependencies import (
    get_agent_activity_service,
    get_mcp_status_service,
)
from ragson_server.application.mcp.activity import AgentActivityLog
from ragson_server.application.mcp.activity_service import AgentActivityService
from ragson_server.application.mcp.schemas import JobWaitReport, McpStatus, ToolCallReport
from ragson_server.application.mcp.service import McpStatusService
from ragson_server.composition import get_agent_activity_log
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/mcp", tags=["mcp"])
logger = get_logger(__name__)
# Wire contract with apps/console (features/mcp/api/agent-activity-stream.ts).
AGENT_ACTIVITY_EVENT_NAME = "activity"


@router.get("/status", response_model=McpStatus)
async def mcp_status(service: McpStatusService = Depends(get_mcp_status_service)) -> McpStatus:
    return await service.status()


@router.post("/agent-step/skip", status_code=status.HTTP_204_NO_CONTENT)
async def skip_agent_step(service: McpStatusService = Depends(get_mcp_status_service)) -> None:
    await service.skip_agent_step()
    logger.info("agent_step_skipped")


@router.post("/activity/calls", status_code=status.HTTP_204_NO_CONTENT)
async def record_tool_call(
    report: ToolCallReport, service: AgentActivityService = Depends(get_agent_activity_service)
) -> None:
    await service.record_call(report)


@router.post("/activity/jobs", status_code=status.HTTP_204_NO_CONTENT)
async def record_job_wait(
    report: JobWaitReport, service: AgentActivityService = Depends(get_agent_activity_service)
) -> None:
    await service.record_job(report)


@router.get("/activity/events", response_class=EventSourceResponse)
async def stream_agent_activity(
    log: AgentActivityLog = Depends(get_agent_activity_log),
) -> AsyncIterator[ServerSentEvent]:
    """The agents at work: one snapshot on connect, then one after each change. It reads only
    the log, so an open stream holds no app database client."""
    async for activity in log.follow():
        yield ServerSentEvent(event=AGENT_ACTIVITY_EVENT_NAME, raw_data=activity.model_dump_json())
