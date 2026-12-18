import httpx
from fastapi import Depends

from ragson_server.application.mcp.activity import AgentActivityLog, RecordNames
from ragson_server.application.mcp.activity_service import AgentActivityService
from ragson_server.application.mcp.service import McpStatusService
from ragson_server.composition import (
    get_agent_activity_log,
    get_app_database,
    get_http_client,
    get_record_names,
    get_settings,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.mcp.status_client import McpStatusClient


def get_mcp_status_service(
    settings: Settings = Depends(get_settings),
    app_database: AppDatabase = Depends(get_app_database),
    http_client: httpx.AsyncClient = Depends(get_http_client),
) -> McpStatusService:
    return McpStatusService(
        status_client=McpStatusClient(base_url=settings.mcp_status_url, http_client=http_client),
        client_store=app_database.mcp_clients,
        setting_store=app_database.app_settings,
        fallback_mcp_url=settings.mcp_public_url,
    )


def get_agent_activity_service(
    log: AgentActivityLog = Depends(get_agent_activity_log),
    names: RecordNames = Depends(get_record_names),
    app_database: AppDatabase = Depends(get_app_database),
    settings: Settings = Depends(get_settings),
) -> AgentActivityService:
    return AgentActivityService(log=log, names=names, app_database=app_database, settings=settings)
