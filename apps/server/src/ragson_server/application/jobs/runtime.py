import asyncio
from collections.abc import AsyncIterator, Iterable
from contextlib import AsyncExitStack, asynccontextmanager


class ConnectionGates:
    """Bounds the runs in flight per provider connection, across every job that shares it."""

    def __init__(self, *, runs_per_connection: int) -> None:
        self.runs_per_connection = runs_per_connection
        self._gates: dict[str, asyncio.Semaphore] = {}

    @asynccontextmanager
    async def hold(self, connection_ids: Iterable[str]) -> AsyncIterator[None]:
        async with AsyncExitStack() as stack:
            # A fixed order stops two runs that share connections from waiting on each other.
            for connection_id in sorted(set(connection_ids)):
                await stack.enter_async_context(self._gate(connection_id))
            yield

    def _gate(self, connection_id: str) -> asyncio.Semaphore:
        if connection_id not in self._gates:
            self._gates[connection_id] = asyncio.Semaphore(self.runs_per_connection)
        return self._gates[connection_id]
