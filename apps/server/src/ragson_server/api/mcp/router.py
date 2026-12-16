from fastapi import APIRouter, Depends, status

from ragson_server.api.mcp.dependencies import get_mcp_status_service
from ragson_server.application.mcp.schemas import McpStatus
from ragson_server.application.mcp.service import McpStatusService
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/mcp", tags=["mcp"])
logger = get_logger(__name__)


@router.get("/status", response_model=McpStatus)
async def mcp_status(service: McpStatusService = Depends(get_mcp_status_service)) -> McpStatus:
    return await service.status()


@router.post("/agent-step/skip", status_code=status.HTTP_204_NO_CONTENT)
async def skip_agent_step(service: McpStatusService = Depends(get_mcp_status_service)) -> None:
    await service.skip_agent_step()
    logger.info("agent_step_skipped")
