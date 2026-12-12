import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Protocol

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
    def __call__(self, *, timeout_seconds: float) -> tuple[OpenRouterModelInfo, ...]: ...


RefreshRunner = Callable[[Callable[[], None]], None]


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _run_in_daemon_thread(refresh: Callable[[], None]) -> None:
    threading.Thread(target=refresh, name="openrouter-catalog-refresh", daemon=True).start()


class OpenRouterCatalogCache:
    # Kept in memory only: the Artificial Analysis terms forbid storing their scores.
    # Refreshes run off the request path, so a slow or offline OpenRouter never delays listing.
    def __init__(
        self,
        *,
        refresh_after: timedelta,
        retry_after: timedelta,
        timeout_seconds: float,
        enabled: bool,
        fetch: CatalogFetcher = fetch_openrouter_model_catalog,
        now: Callable[[], datetime] = _utc_now,
        run_refresh: RefreshRunner = _run_in_daemon_thread,
    ) -> None:
        self._refresh_after = refresh_after
        self._retry_after = retry_after
        self._timeout_seconds = timeout_seconds
        self._enabled = enabled
        self._fetch = fetch
        self._now = now
        self._run_refresh = run_refresh
        self._lock = threading.Lock()
        self._catalog = EMPTY_OPENROUTER_CATALOG
        self._next_fetch_at: datetime | None = None
        self._is_refreshing = False

    def catalog(self) -> OpenRouterCatalog:
        if not self._enabled:
            return EMPTY_OPENROUTER_CATALOG
        with self._lock:
            is_due = self._next_fetch_at is None or self._now() >= self._next_fetch_at
            starts_refresh = is_due and not self._is_refreshing
            if starts_refresh:
                self._is_refreshing = True
        if starts_refresh:
            self._run_refresh(self._refresh)
        return self._catalog

    def warm_up(self) -> None:
        self.catalog()

    def _refresh(self) -> None:
        try:
            models = self._fetch(timeout_seconds=self._timeout_seconds)
        except ModelCatalogUnavailableError as error:
            logger.warning("openrouter_catalog_unavailable", error=error.reason)
            with self._lock:
                self._next_fetch_at = self._now() + self._retry_after
                self._is_refreshing = False
            return
        fetched_at = self._now()
        with self._lock:
            self._catalog = OpenRouterCatalog(
                models={model.model_id: model for model in models},
                retrieved_on=fetched_at.date(),
            )
            self._next_fetch_at = fetched_at + self._refresh_after
            self._is_refreshing = False
