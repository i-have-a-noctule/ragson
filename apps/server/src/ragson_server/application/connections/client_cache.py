import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable


class ClientCache[KeyT, ClientT]:
    def __init__(
        self, *, maximum_entries: int, on_evict: Callable[[ClientT], Awaitable[None]] | None = None
    ) -> None:
        self._maximum_entries = maximum_entries
        self._on_evict = on_evict
        self._clients: OrderedDict[KeyT, ClientT] = OrderedDict()
        self._build_locks: dict[KeyT, asyncio.Lock] = {}

    async def get_or_build(self, key: KeyT, build: Callable[[], Awaitable[ClientT]]) -> ClientT:
        """Nothing awaits after the client enters the cache, so the caller can hold it in time."""
        if key in self._clients:
            return self._recently_used(key)
        build_lock = self._build_locks.setdefault(key, asyncio.Lock())
        async with build_lock:
            if key in self._clients:
                return self._recently_used(key)
            # Before the build: a cancel after it would leave a connected client that nobody closes.
            await self._make_room()
            client = await build()
            self._clients[key] = client
            return client

    async def evict(self, should_evict: Callable[[KeyT], bool]) -> None:
        stale_keys = [key for key in self._clients if should_evict(key)]
        self._build_locks = {
            key: lock
            for key, lock in self._build_locks.items()
            if lock.locked() or not should_evict(key)
        }
        for client in [self._clients.pop(stale_key) for stale_key in stale_keys]:
            await self._evicted(client)

    def take_all(self) -> tuple[ClientT, ...]:
        """Empties the cache at shutdown. The owner closes each client."""
        clients = tuple(self._clients.values())
        self._clients.clear()
        return clients

    async def _make_room(self) -> None:
        while len(self._clients) >= self._maximum_entries:
            _, least_recent_client = self._clients.popitem(last=False)
            await self._evicted(least_recent_client)

    async def _evicted(self, client: ClientT) -> None:
        if self._on_evict is not None:
            await self._on_evict(client)

    def _recently_used(self, key: KeyT) -> ClientT:
        self._clients.move_to_end(key)
        return self._clients[key]
