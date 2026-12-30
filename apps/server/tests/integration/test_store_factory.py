"""A saved store connection, from the form of the console to a working client.

Catches:
- a setting of the form that the server reads under another name, so a correct store fails its test
- a wrong address that the connection test reports as connected
- an error message that shows the password of the store
"""

import re
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field

import httpx
import pytest

from ragson_testkit.server import RunningServer
from ragson_testkit.stack import TestStack


@dataclass(frozen=True)
class SavedStore:
    """The values that a user types. `{service:port}` stands for the address of a container."""

    store_type: str
    settings: dict[str, str] = field(default_factory=dict)
    secrets: dict[str, str] = field(default_factory=dict)


POSTGRES_URL = "postgresql://rag:ragpassword123@{postgres-app:5432}/rag"
STORES = [
    SavedStore("qdrant", {"url": "http://{qdrant:6333}"}),
    SavedStore("pgvector", secrets={"database_url": POSTGRES_URL}),
    SavedStore("lancedb", {"folder": "factory_test"}),
    SavedStore("postgres", secrets={"database_url": POSTGRES_URL}),
    SavedStore("memgraph", {"uri": "bolt://{memgraph:7687}"}),
    SavedStore("ladybug", {"folder": "factory_test"}),
]
NIGHTLY_STORES = [
    SavedStore("chroma", {"host": "127.0.0.1", "port": "{port of chroma:8000}"}),
    SavedStore(
        "weaviate",
        {"url": "http://{weaviate:8080}", "grpc_port": "{port of weaviate:50051}"},
    ),
    SavedStore("milvus", {"url": "http://{milvus:19530}"}),
    SavedStore("elasticsearch", {"url": "http://{elasticsearch:9200}"}),
    SavedStore("opensearch", {"url": "http://{opensearch:9200}"}),
    SavedStore("elasticsearch_bm25", {"url": "http://{elasticsearch:9200}"}),
    SavedStore("opensearch_bm25", {"url": "http://{opensearch:9200}"}),
    SavedStore(
        "neo4j", {"uri": "bolt://{neo4j:7687}", "user": "neo4j"}, {"password": "ragson-test"}
    ),
    SavedStore("falkordb", {"uri": "redis://{falkordb:6379}"}),
]
EVERY_STORE = [
    *(pytest.param(store, id=store.store_type) for store in STORES),
    *(
        pytest.param(store, id=store.store_type, marks=pytest.mark.nightly)
        for store in NIGHTLY_STORES
    ),
]


ADDRESS_PATTERN = re.compile(r"\{(port of )?([a-z0-9-]+):(\d+)\}")


def with_addresses(stack: TestStack, values: Mapping[str, str]) -> dict[str, str]:
    def address(found: re.Match[str]) -> str:
        container = (found[2], int(found[3]))
        return str(stack.port(*container)) if found[1] else stack.address(*container)

    return {name: ADDRESS_PATTERN.sub(address, value) for name, value in values.items()}


@pytest.fixture
def save_connection(
    running_server: RunningServer, unique_name: Callable[[str], str]
) -> Iterator[Callable[[SavedStore], str]]:
    client = running_server.client
    connection_ids: list[str] = []

    def save(store: SavedStore) -> str:
        created = client.post(
            "/infrastructure/connections",
            json={
                "infrastructure_type": store.store_type,
                "display_name": unique_name(store.store_type),
                "settings": store.settings,
                "secrets": store.secrets,
            },
        )
        assert created.status_code == 201, created.text
        connection_ids.append(created.json()["connection_id"])
        return connection_ids[-1]

    yield save
    client.post(
        "/infrastructure/connections/batch-delete", json={"connection_ids": connection_ids}
    ).raise_for_status()


def connection_test(server: RunningServer, connection_id: str) -> httpx.Response:
    return server.client.post(f"/infrastructure/connections/{connection_id}/test")


@pytest.mark.parametrize("store", EVERY_STORE)
def test_a_saved_connection_reaches_its_store(
    running_server: RunningServer,
    save_connection: Callable[[SavedStore], str],
    stack: TestStack,
    store: SavedStore,
) -> None:
    connection_id = save_connection(
        SavedStore(
            store.store_type,
            with_addresses(stack, store.settings),
            with_addresses(stack, store.secrets),
        )
    )

    status = connection_test(running_server, connection_id).json()

    assert (status["state"], status["checks"][0]["error"]) == ("ok", None)


def test_a_wrong_address_fails_and_the_message_hides_the_password(
    running_server: RunningServer, save_connection: Callable[[SavedStore], str]
) -> None:
    connection_id = save_connection(
        SavedStore(
            "pgvector",
            secrets={"database_url": "postgresql://rag:very-secret-word@127.0.0.1:1/rag"},
        )
    )

    answer = connection_test(running_server, connection_id)

    assert answer.json()["state"] == "failing"
    assert "127.0.0.1" in answer.json()["checks"][0]["error"]
    assert "very-secret-word" not in answer.text
