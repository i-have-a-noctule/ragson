"""The stores of the contract tests. A new store joins its list and gets no test file of its own."""

import fcntl
from collections.abc import Callable, Generator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from tempfile import gettempdir

import pytest

from ragson_testkit.stack import REPOSITORY_ROOT

# The address of a service, by its name and its container port: `stack.address`, or a relay to it.
AddressOf = Callable[[str, int], str]


@dataclass(frozen=True, slots=True)
class StoreBackend:
    name: str
    is_embedded: bool = False
    is_nightly: bool = False


VECTOR_STORES = (
    StoreBackend("qdrant"),
    StoreBackend("pgvector"),
    StoreBackend("lancedb", is_embedded=True),
    StoreBackend("chroma", is_nightly=True),
    StoreBackend("weaviate", is_nightly=True),
    StoreBackend("milvus", is_nightly=True),
    StoreBackend("elasticsearch", is_nightly=True),
    StoreBackend("opensearch", is_nightly=True),
)
LEXICAL_STORES = (
    StoreBackend("sqlite_fts5", is_embedded=True),
    StoreBackend("elasticsearch", is_nightly=True),
    StoreBackend("opensearch", is_nightly=True),
)
GRAPH_STORES = (
    StoreBackend("memgraph"),
    StoreBackend("ladybug", is_embedded=True),
    StoreBackend("neo4j", is_nightly=True),
    StoreBackend("falkordb", is_nightly=True),
)


def every_store(backends: Sequence[StoreBackend]) -> list[object]:
    """The parameters of a contract fixture: one run for each store."""
    return [
        pytest.param(
            backend, id=backend.name, marks=[pytest.mark.nightly] if backend.is_nightly else []
        )
        for backend in backends
    ]


def every_server(backends: Sequence[StoreBackend]) -> list[object]:
    """The stores that can go down, because they run in a process of their own."""
    return every_store([backend for backend in backends if not backend.is_embedded])


@contextmanager
def one_connection_at_a_time(backend: StoreBackend) -> Generator[None]:
    """A store creates its catalog on the first connection, and two workers must not race for it.

    The server has the same lock around each connection (`InfrastructureFactory`).
    """
    lock_path = Path(gettempdir()) / f"ragson-test-{REPOSITORY_ROOT.name}-{backend.name}.lock"
    with lock_path.open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield
