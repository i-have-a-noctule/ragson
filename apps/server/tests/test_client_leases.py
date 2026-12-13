import asyncio
from typing import override

import pytest

from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_server.application.connections.client_cache import ClientCache
from ragson_server.application.connections.client_leases import ClientLeases, LeasedClient

KEY = "qdrant#1"


class ClosingVectorStore(FakeVectorStore):
    def __init__(self) -> None:
        super().__init__()
        self.is_closed = False

    @override
    async def _close(self) -> None:
        self.is_closed = True


class SlowBuilder:
    def __init__(self, *, failures: int = 0) -> None:
        self._failures_left = failures
        self.built: list[ClosingVectorStore] = []

    async def build(self) -> LeasedClient[ClosingVectorStore]:
        await asyncio.sleep(0.01)
        if self._failures_left:
            self._failures_left -= 1
            raise ConnectionRefusedError
        self.built.append(ClosingVectorStore())
        return LeasedClient(self.built[-1])


def vector_store_cache() -> ClientCache[str, LeasedClient[ClosingVectorStore]]:
    return ClientCache(maximum_entries=2, on_evict=LeasedClient.retire)


async def test_parallel_requests_for_a_new_key_connect_once():
    cache = vector_store_cache()
    builder = SlowBuilder()

    clients = await asyncio.gather(*(cache.get_or_build(KEY, builder.build) for _ in range(10)))

    assert len(builder.built) == 1
    assert all(client is clients[0] for client in clients)


async def test_a_failed_connect_leaves_no_entry_and_the_next_one_waits_its_turn():
    cache = vector_store_cache()
    builder = SlowBuilder(failures=1)
    first, second = (asyncio.create_task(cache.get_or_build(KEY, builder.build)) for _ in range(2))

    with pytest.raises(ConnectionRefusedError):
        await first
    newcomer = await cache.get_or_build(KEY, builder.build)

    assert await second is newcomer
    assert len(builder.built) == 1


async def test_a_replaced_client_closes_after_its_last_holder_and_not_before():
    cache = vector_store_cache()
    builder = SlowBuilder()

    async with ClientLeases() as request_leases:
        store = request_leases.hold(await cache.get_or_build(KEY, builder.build))
        job_leases = request_leases.fork()
    await cache.evict(lambda key: key == KEY)
    closed_while_the_job_runs = store.is_closed
    await job_leases.release_all()

    assert closed_while_the_job_runs is False
    assert store.is_closed is True


async def test_an_unused_client_closes_when_the_cache_needs_its_place():
    cache = vector_store_cache()
    builder = SlowBuilder()

    for key in ("first", "second", "third"):
        async with ClientLeases() as leases:
            leases.hold(await cache.get_or_build(key, builder.build))

    assert [store.is_closed for store in builder.built] == [True, False, False]
