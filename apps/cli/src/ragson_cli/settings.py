from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_WEB_URL = "http://localhost:8080"
DEFAULT_MCP_HOST = "127.0.0.1"
DEFAULT_MCP_PORT = 8765
DEFAULT_REQUEST_TIMEOUT_SECONDS = 60.0
DEFAULT_JOB_POLL_SECONDS = 5.0
API_PATH_PREFIX = "/api"
MCP_PATH = "/mcp"
LOCAL_BIND_HOSTS = frozenset({"0.0.0.0", "127.0.0.1"})


class AgentSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="RAGSON_",
        env_file=".env",
        env_ignore_empty=True,
        extra="ignore",
        frozen=True,
    )

    admin_api_token: SecretStr | None = Field(default=None, validation_alias="ADMIN_API_TOKEN")
    web_url: str = DEFAULT_WEB_URL
    api_url_override: str = Field(default="", validation_alias="RAGSON_API_URL")
    data_directory: Path = Path("data")
    inbox_directory: Path = Path("data/inbox")
    mcp_host: str = DEFAULT_MCP_HOST
    mcp_port: int = Field(default=DEFAULT_MCP_PORT, ge=1, le=65535)
    request_timeout_seconds: float = Field(default=DEFAULT_REQUEST_TIMEOUT_SECONDS, gt=0)
    job_poll_seconds: float = Field(default=DEFAULT_JOB_POLL_SECONDS, gt=0)
    startup_banner: bool = True

    @field_validator("web_url", "api_url_override")
    @classmethod
    def without_trailing_slash(cls, url: str) -> str:
        return url.rstrip("/")

    @property
    def api_url(self) -> str:
        return self.api_url_override or f"{self.web_url}{API_PATH_PREFIX}"

    @property
    def mcp_url(self) -> str:
        reachable_host = "localhost" if self.mcp_host in LOCAL_BIND_HOSTS else self.mcp_host
        return f"http://{reachable_host}:{self.mcp_port}{MCP_PATH}"
