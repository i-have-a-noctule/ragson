from fastapi import Depends

from ragson_server.application.mcp.service import McpStatusService
from ragson_server.composition import get_app_database, get_settings
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.mcp.status_client import McpStatusClient


def get_mcp_status_service(
    settings: Settings = Depends(get_settings),
    app_database: AppDatabase = Depends(get_app_database),
) -> McpStatusService:
    return McpStatusService(
        status_client=McpStatusClient(base_url=settings.mcp_status_url),
        client_store=app_database.mcp_clients,
        fallback_mcp_url=settings.mcp_public_url,
    )
