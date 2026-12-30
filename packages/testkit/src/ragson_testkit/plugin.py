import os
import secrets
import sys
from collections.abc import AsyncIterator, Callable, Generator, Iterator, Mapping, Sequence
from importlib import import_module
from pathlib import Path

import httpx
import pytest
from hypothesis import settings

from ragson_testkit.relay import TcpRelay
from ragson_testkit.server import RunningServer, server_environment
from ragson_testkit.stack import TestStack
from ragson_testkit.store_backends import AddressOf
from ragson_testkit.wiremock import Lane

INTEGRATION_FOLDER = "integration"
NETWORK_EVENTS = frozenset({"socket.connect", "socket.getaddrinfo"})
# An address of the internet families is a tuple; a Unix socket has a path.
INTERNET_ADDRESS_TYPE = tuple

settings.register_profile("local", max_examples=100)
settings.register_profile("ci", max_examples=200, deadline=None, print_blob=True)


class NetworkInUnitTestError(RuntimeError):
    def __init__(self, event: str) -> None:
        super().__init__(
            f"TESTS.md rule 11: a unit test opened the network ({event}). "
            "Move it to tests/integration/, or remove the call."
        )


class NetworkGuard:
    def __init__(self) -> None:
        self.is_active = False
        self.blocked: list[NetworkInUnitTestError] = []

    def audit(self, event: str, arguments: tuple[object, ...]) -> None:
        if not self.is_active or event not in NETWORK_EVENTS:
            return
        if event == "socket.connect" and not isinstance(arguments[1], INTERNET_ADDRESS_TYPE):
            return
        error = NetworkInUnitTestError(event)
        self.blocked.append(error)
        raise error


NETWORK_GUARD = NetworkGuard()


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption("--shard", help="`2/3` runs the second of three parts, for parallel CI jobs")


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "integration: needs the containers of `make test-up`")
    config.addinivalue_line("markers", "nightly: needs an optional store, so it runs at night")
    settings.load_profile("ci" if os.environ.get("CI") else "local")
    # An audit hook sees each connection, also the ones of a vendor library, and has no removal.
    sys.addaudithook(NETWORK_GUARD.audit)


@pytest.hookimpl(wrapper=True)
def pytest_collection_modifyitems(
    config: pytest.Config, items: list[pytest.Item]
) -> Generator[None]:
    for item in items:
        if INTEGRATION_FOLDER in item.path.parts:
            item.add_marker(pytest.mark.integration)
    # The other plugins apply `-m` and `-k` here, so each part gets its share of the chosen tests.
    yield
    # Without the option nothing is cut, or a defect of the cut could drop its own test.
    if shard := config.getoption("--shard"):
        items[:] = shard_of(items, str(shard))


def shard_of[Item](items: Sequence[Item], shard: str) -> Sequence[Item]:
    """Deals the items like cards, so the slow tests of one file go to different parts."""
    number, count = map(int, shard.split("/"))
    if not 1 <= number <= count:
        raise pytest.UsageError(f"--shard {shard}: the part must be from 1 to {count}")
    return items[number - 1 :: count]


@pytest.fixture(autouse=True)
def _no_network_in_the_unit_tier(request: pytest.FixtureRequest) -> Iterator[None]:
    if INTEGRATION_FOLDER in request.path.parts:
        yield
        return
    NETWORK_GUARD.blocked.clear()
    NETWORK_GUARD.is_active = True
    yield
    NETWORK_GUARD.is_active = False
    # A library can swallow the error, so the test fails here too.
    if NETWORK_GUARD.blocked:
        raise NETWORK_GUARD.blocked[0]


@pytest.fixture(scope="session")
def stack() -> TestStack:
    return TestStack()


@pytest.fixture
def unique_name() -> Callable[[str], str]:
    """`unique_name("kb")` gives a name such as `kb_3f9a1c20`."""
    return _unique_name


def _unique_name(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(4)}"


def _new_lane(stack: TestStack) -> Lane:
    return Lane(
        server_url=f"http://{stack.address('wiremock', 8080)}", lane_id=_unique_name("lane")
    )


@pytest.fixture
def lane(stack: TestStack) -> Lane:
    return _new_lane(stack)


@pytest.fixture
def postgres_database_url(stack: TestStack) -> Iterator[str]:
    # The CLI has no Postgres driver, and only the SDK and the server use this fixture.
    psycopg = import_module("psycopg")
    database = _unique_name("test")
    with psycopg.connect(stack.postgres_url("rag"), autocommit=True) as connection:
        connection.execute(f'CREATE DATABASE "{database}"')
        yield stack.postgres_url(database)
        connection.execute(f'DROP DATABASE "{database}" WITH (FORCE)')


@pytest.fixture
def relay_to() -> Iterator[Callable[[str], TcpRelay]]:
    relays: list[TcpRelay] = []

    def open_relay(target_address: str) -> TcpRelay:
        relays.append(TcpRelay(target_address))
        return relays[-1]

    yield open_relay
    for relay in relays:
        relay.stop()


@pytest.fixture
def closed_address(stack: TestStack, relay_to: Callable[[str], TcpRelay]) -> AddressOf:
    """Gives each service an address where nothing listens, as a store that is down."""

    def address(service: str, container_port: int) -> str:
        relay = relay_to(stack.address(service, container_port))
        relay.stop()
        return relay.address

    return address


@pytest.fixture
async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


@pytest.fixture
def start_server(
    stack: TestStack, lane: Lane, tmp_path_factory: pytest.TempPathFactory
) -> Iterator[Callable[[Mapping[str, str]], RunningServer]]:
    """Starts a server that only this test uses; its values replace the ones of the test server."""
    servers: list[RunningServer] = []

    def start(environment: Mapping[str, str]) -> RunningServer:
        servers.append(
            RunningServer(
                directory=tmp_path_factory.mktemp("server"),
                environment={**server_environment(stack=stack, lane=lane), **environment},
            )
        )
        return servers[-1]

    yield start
    for server in servers:
        server.close()


@pytest.fixture(scope="session")
def running_lane(stack: TestStack) -> Lane:
    """The provider of `running_server`. Every test of the worker uses it, one after the other."""
    return _new_lane(stack)


@pytest.fixture(scope="session")
def running_server(
    stack: TestStack, running_lane: Lane, tmp_path_factory: pytest.TempPathFactory
) -> Iterator[RunningServer]:
    directory: Path = tmp_path_factory.mktemp("server")
    server = RunningServer(
        directory=directory, environment=server_environment(stack=stack, lane=running_lane)
    )
    yield server
    server.close()
