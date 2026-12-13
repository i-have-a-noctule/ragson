import httpx

from ragson_server.infrastructure.mcp.schemas import McpServerStatusReport
from ragson_server.logging_config import get_logger

STATUS_PATH = "/status"
DEFAULT_TIMEOUT_SECONDS = 2.0

logger = get_logger(__name__)


class McpStatusClient:
    def __init__(
        self,
        *,
        base_url: str,
        http_client: httpx.AsyncClient,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        self._http_client = http_client
        self._status_url = f"{base_url.rstrip('/')}{STATUS_PATH}"
        self._timeout_seconds = timeout_seconds

    async def read(self) -> McpServerStatusReport | None:
        """Returns None when the MCP server does not answer.

        A report in the wrong shape raises: it is a version mismatch between the two apps.
        """
        try:
            response = await self._http_client.get(self._status_url, timeout=self._timeout_seconds)
            response.raise_for_status()
        except httpx.HTTPError as error:
            logger.info("mcp_status_unreachable", url=self._status_url, reason=str(error))
            return None
        return McpServerStatusReport.model_validate_json(response.content)
