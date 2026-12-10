from collections.abc import AsyncGenerator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass

import httpx
from fastmcp import Context, FastMCP

from ragson_agent.api_client import RagsonApi
from ragson_agent.inbox import Inbox
from ragson_agent.settings import AgentSettings
from ragson_agent.ui_urls import UiUrls

SERVICES_KEY = "services"


@dataclass(frozen=True)
class AgentServices:
    settings: AgentSettings
    api: RagsonApi
    urls: UiUrls
    inbox: Inbox


@dataclass(frozen=True)
class ServicesLifespan:
    settings: AgentSettings
    transport: httpx.AsyncBaseTransport | None = None

    def __call__(self, server: FastMCP) -> AbstractAsyncContextManager[dict[str, AgentServices]]:
        return _serve_with_services(self.settings, self.transport)


@asynccontextmanager
async def _serve_with_services(
    settings: AgentSettings, transport: httpx.AsyncBaseTransport | None
) -> AsyncGenerator[dict[str, AgentServices]]:
    async with RagsonApi.from_settings(settings, transport=transport) as api:
        yield {
            SERVICES_KEY: AgentServices(
                settings=settings,
                api=api,
                urls=UiUrls(web_url=settings.web_url),
                inbox=Inbox(directory=settings.inbox_directory),
            )
        }


def services_of(context: Context) -> AgentServices:
    services = context.lifespan_context[SERVICES_KEY]
    if not isinstance(services, AgentServices):
        raise TypeError(SERVICES_KEY)
    return services
