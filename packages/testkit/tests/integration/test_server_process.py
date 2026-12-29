"""The real server process and the relay that the integration tests start.

Catches:
- a test server that reads the .env or the data of the developer
- a restart that loses the data of the server
- a relay that keeps a store reachable after a test stopped it
"""

import httpx
import psycopg
import pytest

from ragson_testkit.server import RunningServer


def saved_testset_names(server: RunningServer) -> list[str]:
    return [testset["name"] for testset in server.client.get("/testsets").json()]


def test_a_killed_server_comes_back_with_its_data(start_server) -> None:
    server = start_server({})
    created = server.client.post("/testsets", json={"name": "Refund questions"})
    created.raise_for_status()

    server.kill()
    server.restart()

    assert saved_testset_names(server) == ["Refund questions"]


def test_the_server_refuses_a_request_with_no_token(running_server: RunningServer) -> None:
    answer = httpx.get(f"{running_server.base_url}/testsets")

    assert answer.status_code == 401


def test_a_stopped_relay_cuts_the_store_and_a_started_one_gives_it_back(
    stack, relay_to, postgres_database_url: str
) -> None:
    store_address = stack.address("postgres-app", 5432)
    relay = relay_to(store_address)
    relayed_url = postgres_database_url.replace(store_address, relay.address)
    connection = psycopg.connect(relayed_url)

    relay.stop()

    with pytest.raises(psycopg.OperationalError):
        connection.execute("SELECT 1")
    with pytest.raises(psycopg.OperationalError):
        psycopg.connect(relayed_url)

    relay.start()

    with psycopg.connect(relayed_url) as fresh_connection:
        assert fresh_connection.execute("SELECT 1").fetchone() == (1,)
