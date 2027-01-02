"""The cached model list of a subscription, over real HTTP.

Catches:
- a list that disappears because models.dev does not answer
- a model that loses its price after one failed read of models.dev
- a refresh that the user asks for and that shows the old list
- a new price that no cached model learns about
- a server that reads the lists on each call, or that waits a day after a failure
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from pydantic import JsonValue

from ragson_server.application.providers.subscription_catalog import SubscriptionCatalogCache
from ragson_server.infrastructure.connections.subscription_models import fetch_opencode_go_models
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

A_DAY = timedelta(hours=24)
FIVE_MINUTES = timedelta(minutes=5)
LIST_ROUTE = "models"
FACTS_ROUTE = "api.json"


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2027, 1, 2, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def new_cache(
    lane: Lane, http_client: httpx.AsyncClient, clock: Clock
) -> Callable[..., SubscriptionCatalogCache]:
    def cache(*, enabled: bool = True) -> SubscriptionCatalogCache:
        return SubscriptionCatalogCache(
            http_client=http_client,
            origin=lane.root_url(),
            models_dev_origin=lane.root_url(),
            models_dev_key="opencode-go",
            fetch_models=fetch_opencode_go_models,
            refresh_after=A_DAY,
            retry_after=FIVE_MINUTES,
            timeout_seconds=5,
            enabled=enabled,
            now=clock,
        )

    return cache


@pytest.fixture
def cache(new_cache: Callable[..., SubscriptionCatalogCache]) -> SubscriptionCatalogCache:
    return new_cache()


def listing(*model_ids: str) -> JsonValue:
    return {"data": [{"id": model_id, "type": "chat"} for model_id in model_ids]}


def prices(**input_prices: float) -> JsonValue:
    models: JsonValue = {
        model_id: {"cost": {"input": price, "output": 1}}
        for model_id, price in input_prices.items()
    }
    return {"opencode-go": {"models": models}}


def input_prices(cache: SubscriptionCatalogCache) -> dict[str, float | None]:
    return {
        model_id: model.input_cost_per_million_tokens
        for model_id, model in cache.snapshot.models.items()
    }


async def test_the_models_stay_listed_when_models_dev_fails(
    lane: Lane, cache: SubscriptionCatalogCache, clock: Clock
):
    lane.answer_next(LIST_ROUTE, listing("glm", "kimi"))
    lane.answer_next(LIST_ROUTE, listing("glm", "kimi"))
    lane.fail_once(FACTS_ROUTE, status=500)
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))

    async def has_facts() -> bool:
        return input_prices(cache)["glm"] is not None

    await cache.loaded()
    without_facts = input_prices(cache)
    clock.now += FIVE_MINUTES
    cache.catalog()
    await wait_until(has_facts, waits_for="the facts of the second read")

    assert without_facts == {"glm": None, "kimi": None}
    assert input_prices(cache) == {"glm": 1.4, "kimi": None}
    assert len(lane.requests_to(LIST_ROUTE)) == 2


async def test_a_failed_read_keeps_the_last_list_and_its_prices(
    lane: Lane, cache: SubscriptionCatalogCache
):
    lane.answer_next(LIST_ROUTE, listing("glm"))
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))
    lane.fail_once(LIST_ROUTE, status=500)
    lane.fail_once(FACTS_ROUTE, status=500)
    lane.answer_next(LIST_ROUTE, listing("glm", "new"))
    lane.fail_once(FACTS_ROUTE, status=500)

    await cache.loaded()
    await cache.refresh_now()
    after_both_failed = input_prices(cache)
    await cache.refresh_now()

    assert after_both_failed == {"glm": 1.4}
    assert input_prices(cache) == {"glm": 1.4, "new": None}


async def test_the_list_is_read_once_a_day_and_on_request(
    lane: Lane, cache: SubscriptionCatalogCache, clock: Clock
):
    lane.answer_next(LIST_ROUTE, listing("glm"))
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))
    lane.answer_next(LIST_ROUTE, listing("glm", "new"))
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))

    await cache.loaded()
    clock.now += A_DAY - timedelta(seconds=1)
    await cache.loaded()
    reads_in_a_day = len(lane.requests_to(LIST_ROUTE))
    await cache.refresh_now()
    clock.now += A_DAY
    cache.catalog()
    await lane.wait_for_requests(LIST_ROUTE, 3)

    assert reads_in_a_day == 1
    assert list(cache.snapshot.models) == ["glm", "new"]


async def test_only_a_changed_list_tells_its_listeners(lane: Lane, cache: SubscriptionCatalogCache):
    changes: list[dict[str, float | None]] = []

    async def record_change() -> None:
        changes.append(input_prices(cache))

    cache.add_refresh_listener(record_change)
    lane.answer_next(LIST_ROUTE, listing("glm"))
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))
    lane.answer_next(LIST_ROUTE, listing("glm"))
    lane.answer_next(FACTS_ROUTE, prices(glm=1.4))
    lane.answer_next(LIST_ROUTE, listing("glm"))
    lane.answer_next(FACTS_ROUTE, prices(glm=2.8))

    await cache.loaded()
    await cache.refresh_now()
    await cache.refresh_now()

    assert changes == [{"glm": 1.4}, {"glm": 2.8}]


async def test_a_server_that_turns_the_download_off_reads_nothing(
    lane: Lane, new_cache: Callable[..., SubscriptionCatalogCache]
):
    cache = new_cache(enabled=False)

    await cache.loaded()
    await cache.refresh_now()

    assert lane.requests_to(LIST_ROUTE) == []
