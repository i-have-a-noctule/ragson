from fastapi import APIRouter, Depends

from ragson_server.api.mcp.dependencies import get_mcp_status_service
from ragson_server.application.mcp.schemas import McpStatus
from ragson_server.application.mcp.service import McpStatusService

router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.get("/status", response_model=McpStatus)
async def mcp_status(service: McpStatusService = Depends(get_mcp_status_service)) -> McpStatus:
    return await service.status()
