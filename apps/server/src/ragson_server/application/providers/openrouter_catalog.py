import asyncio
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Protocol

import httpx

from ragson_server.application.providers.schemas import OpenRouterCatalog
from ragson_server.infrastructure.connections.errors import ModelCatalogUnavailableError
from ragson_server.infrastructure.connections.openrouter_models import (
    fetch_openrouter_model_catalog,
)
from ragson_server.infrastructure.connections.schemas import OpenRouterModelInfo
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

EMPTY_OPENROUTER_CATALOG = OpenRouterCatalog()


class CatalogFetcher(Protocol):
    async def __call__(
        self, http_client: httpx.AsyncClient, *, timeout_seconds: float
    ) -> tuple[OpenRouterModelInfo, ...]: ...


def _utc_now() -> datetime:
    return datetime.now(UTC)


class OpenRouterCatalogCache:
    # Kept in memory only: the Artificial Analysis terms forbid storing their scores.
    # Refreshes run off the request path, so a slow or offline OpenRouter never delays listing.
    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        refresh_after: timedelta,
        retry_after: timedelta,
        timeout_seconds: float,
        enabled: bool,
        fetch: CatalogFetcher = fetch_openrouter_model_catalog,
        now: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._http_client = http_client
        self._refresh_after = refresh_after
        self._retry_after = retry_after
        self._timeout_seconds = timeout_seconds
        self._enabled = enabled
        self._fetch = fetch
        self._now = now
        self._catalog = EMPTY_OPENROUTER_CATALOG
        self._next_fetch_at: datetime | None = None
        self._refresh_task: asyncio.Task[None] | None = None

    def catalog(self) -> OpenRouterCatalog:
        if not self._enabled:
            return EMPTY_OPENROUTER_CATALOG
        is_due = self._next_fetch_at is None or self._now() >= self._next_fetch_at
        is_refreshing = self._refresh_task is not None and not self._refresh_task.done()
        if is_due and not is_refreshing:
            self._refresh_task = asyncio.create_task(self._refresh())
        return self._catalog

    def warm_up(self) -> None:
        self.catalog()

    async def _refresh(self) -> None:
        try:
            models = await self._fetch(self._http_client, timeout_seconds=self._timeout_seconds)
        except ModelCatalogUnavailableError as error:
            logger.warning("openrouter_catalog_unavailable", error=error.reason)
            self._next_fetch_at = self._now() + self._retry_after
            return
        fetched_at = self._now()
        self._catalog = OpenRouterCatalog(
            models={model.model_id: model for model in models},
            retrieved_on=fetched_at.date(),
        )
        self._next_fetch_at = fetched_at + self._refresh_after
