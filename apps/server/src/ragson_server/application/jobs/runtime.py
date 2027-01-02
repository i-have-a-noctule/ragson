import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from contextlib import AsyncExitStack, asynccontextmanager

OwnRunLimit = Callable[[str], Awaitable[int | None]]


async def no_own_limit(connection_id: str) -> None:
    return None


class ConnectionGates:
    """Bounds the runs in flight per provider connection, across every job that shares it."""

    def __init__(
        self, *, runs_per_connection: int, own_limit_of: OwnRunLimit = no_own_limit
    ) -> None:
        self.runs_per_connection = runs_per_connection
        self._own_limit_of = own_limit_of
        self._gates: dict[str, asyncio.Semaphore] = {}

    @asynccontextmanager
    async def hold(self, connection_ids: Iterable[str]) -> AsyncIterator[None]:
        async with AsyncExitStack() as stack:
            # A fixed order stops two runs that share connections from waiting on each other.
            for connection_id in sorted(set(connection_ids)):
                await stack.enter_async_context(await self._gate(connection_id))
            yield

    async def _gate(self, connection_id: str) -> asyncio.Semaphore:
        if connection_id not in self._gates:
            own_limit = await self._own_limit_of(connection_id) or self.runs_per_connection
            # Another run can add the gate during the await, and both must share one.
            self._gates.setdefault(
                connection_id, asyncio.Semaphore(min(own_limit, self.runs_per_connection))
            )
        return self._gates[connection_id]
