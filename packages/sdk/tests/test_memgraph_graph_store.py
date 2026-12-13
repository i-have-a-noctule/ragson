from dataclasses import dataclass, field

import pytest

from ragson_sdk.graph_stores.schemas import GraphStoreName
from ragson_sdk.integrations.memgraph.graph_store import (
    MEMGRAPH_CONCEPT_INDEX_QUERY,
    SHOW_VERSION_QUERY,
    MemgraphGraphStore,
)
from ragson_sdk.integrations.neo4j.graph_store import LIST_KNOWLEDGE_BASE_IDS_QUERY

MEMGRAPH_VERSION = "3.2.0"


@dataclass
class _FakeQueryResult:
    async def single(self, *, strict: bool) -> tuple[str]:
        assert strict
        return (MEMGRAPH_VERSION,)

    async def data(self) -> list[dict[str, str]]:
        return []

    async def consume(self) -> None:
        return None


@dataclass
class _FakeSession:
    queries: list[str]

    async def __aenter__(self) -> "_FakeSession":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def run(self, query: str) -> _FakeQueryResult:
        self.queries.append(query)
        return _FakeQueryResult()


@dataclass
class _FakeDriver:
    auth: tuple[str, str] | None
    queries: list[str] = field(default_factory=list[str])

    def session(self, database: str | None = None) -> _FakeSession:
        return _FakeSession(queries=self.queries)


@dataclass
class _FakeDriverFactory:
    drivers: list[_FakeDriver] = field(default_factory=list[_FakeDriver])

    def __call__(self, uri: str, *, auth: tuple[str, str] | None) -> _FakeDriver:
        driver = _FakeDriver(auth=auth)
        self.drivers.append(driver)
        return driver


async def test_memgraph_store_reads_the_version_and_creates_its_own_index(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    driver_factory = _FakeDriverFactory()
    monkeypatch.setattr("neo4j.AsyncGraphDatabase.driver", driver_factory)
    store = MemgraphGraphStore(uri="bolt://memgraph:7687", user="", password="")

    knowledge_base_ids = await store.list_knowledge_base_ids()

    assert store.name is GraphStoreName.MEMGRAPH
    assert knowledge_base_ids == ()
    assert await store.server_version() == MEMGRAPH_VERSION
    (driver,) = driver_factory.drivers
    assert driver.auth is None
    assert driver.queries == [
        MEMGRAPH_CONCEPT_INDEX_QUERY,
        LIST_KNOWLEDGE_BASE_IDS_QUERY,
        SHOW_VERSION_QUERY,
    ]
