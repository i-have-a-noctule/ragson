from fastapi import APIRouter, Depends

from rag_server.api.mcp.dependencies import get_mcp_status_service
from rag_server.application.mcp.schemas import McpStatus
from rag_server.application.mcp.service import McpStatusService

router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.get("/status", response_model=McpStatus)
def mcp_status(service: McpStatusService = Depends(get_mcp_status_service)) -> McpStatus:
    return service.status()
