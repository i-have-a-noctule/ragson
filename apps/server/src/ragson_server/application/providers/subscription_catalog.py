import asyncio
from collections.abc import Awaitable, Callable, Mapping
from datetime import UTC, datetime, timedelta

import httpx
from pydantic import Field, ValidationError

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.catalogs.schemas import SubscriptionModel, SubscriptionModelFacts
from ragson_server.infrastructure.connections.subscription_models import (
    SubscriptionModelsFetcher,
    fetch_models_dev_facts,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

CatalogRefreshListener = Callable[[], Awaitable[None]]
UNREADABLE_LIST_ERRORS = (httpx.HTTPError, ValidationError)
NO_FACTS = SubscriptionModelFacts()


class SubscriptionCatalog(FrozenModel):
    models: dict[str, SubscriptionModel] = Field(default_factory=dict)


EMPTY_SUBSCRIPTION_CATALOG = SubscriptionCatalog()


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _with_known_facts(
    listed: SubscriptionModel,
    facts: SubscriptionModelFacts,
    previous: SubscriptionModel | None,
) -> SubscriptionModel:
    """The provider wins, then models.dev, then what the last catalog knew."""
    return SubscriptionModel.model_validate(
        {
            **(previous.model_dump(exclude_none=True) if previous else {}),
            **facts.model_dump(exclude_none=True),
            **listed.model_dump(exclude_none=True),
        }
    )


class SubscriptionCatalogCache:
    """The models of one subscription: the provider says which exist, models.dev adds facts."""

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        origin: str,
        models_dev_origin: str,
        models_dev_key: str,
        fetch_models: SubscriptionModelsFetcher,
        refresh_after: timedelta,
        retry_after: timedelta,
        timeout_seconds: float,
        enabled: bool,
        now: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._http_client = http_client
        self._origin = origin
        self._models_dev_origin = models_dev_origin
        self._models_dev_key = models_dev_key
        self._fetch_models = fetch_models
        self._refresh_after = refresh_after
        self._retry_after = retry_after
        self._timeout_seconds = timeout_seconds
        self._enabled = enabled
        self._now = now
        self._catalog = EMPTY_SUBSCRIPTION_CATALOG
        self._next_fetch_at: datetime | None = None
        self._refresh_task: asyncio.Task[None] | None = None
        self._refresh_listeners: list[CatalogRefreshListener] = []

    @property
    def snapshot(self) -> SubscriptionCatalog:
        """The last known catalog. It starts no task, so a worker thread can read it."""
        return self._catalog

    def catalog(self) -> SubscriptionCatalog:
        """The last known catalog, and a background refresh when it is old."""
        is_due = self._next_fetch_at is None or self._now() >= self._next_fetch_at
        if self._enabled and is_due:
            self._running_refresh()
        return self._catalog

    def warm_up(self) -> None:
        self.catalog()

    async def loaded(self) -> SubscriptionCatalog:
        """Waits for the first fetch only, so a new model knows its price and its limits."""
        self.catalog()
        if not self._catalog.models and self._refresh_task is not None:
            await asyncio.shield(self._refresh_task)
        return self._catalog

    async def refresh_now(self) -> SubscriptionCatalog:
        """For Refresh from provider: it joins a refresh that runs, else starts one."""
        if self._enabled:
            await asyncio.shield(self._running_refresh())
        return self._catalog

    def add_refresh_listener(self, listener: CatalogRefreshListener) -> None:
        self._refresh_listeners.append(listener)

    def _running_refresh(self) -> asyncio.Task[None]:
        if self._refresh_task is None or self._refresh_task.done():
            self._refresh_task = asyncio.create_task(self._refresh())
        return self._refresh_task

    async def _refresh(self) -> None:
        listed_models, facts = await asyncio.gather(self._listed_models(), self._models_dev_facts())
        if listed_models is None:
            self._next_fetch_at = self._now() + self._retry_after
            return
        previous = self._catalog
        self._catalog = SubscriptionCatalog(
            models={
                model.model_id: _with_known_facts(
                    model,
                    facts.get(model.model_id, NO_FACTS),
                    previous.models.get(model.model_id),
                )
                for model in listed_models
            }
        )
        self._next_fetch_at = self._now() + (self._refresh_after if facts else self._retry_after)
        if self._catalog != previous:
            for listener in self._refresh_listeners:
                await listener()

    async def _listed_models(self) -> tuple[SubscriptionModel, ...] | None:
        try:
            return await self._fetch_models(
                self._http_client,
                origin=self._origin,
                api_key=None,
                timeout_seconds=self._timeout_seconds,
            )
        except UNREADABLE_LIST_ERRORS as error:
            logger.warning("subscription_models_unavailable", origin=self._origin, error=str(error))
            return None

    async def _models_dev_facts(self) -> Mapping[str, SubscriptionModelFacts]:
        try:
            return await fetch_models_dev_facts(
                self._http_client,
                origin=self._models_dev_origin,
                provider_key=self._models_dev_key,
                timeout_seconds=self._timeout_seconds,
            )
        except UNREADABLE_LIST_ERRORS as error:
            logger.warning(
                "models_dev_unavailable", provider=self._models_dev_key, error=str(error)
            )
            return {}
