import threading
from collections import OrderedDict
from collections.abc import Callable
from typing import Generic, TypeVar

KeyT = TypeVar("KeyT")
ClientT = TypeVar("ClientT")

# Requests that fetched a client just before it was evicted may still be using it.
RETIRED_CLIENT_GRACE_SECONDS = 300.0


class ClientCache(Generic[KeyT, ClientT]):
    def __init__(
        self,
        *,
        maximum_entries: int,
        retire: Callable[[ClientT], None] | None = None,
        retirement_grace_seconds: float = RETIRED_CLIENT_GRACE_SECONDS,
    ) -> None:
        self._maximum_entries = maximum_entries
        self._retire = retire
        self._retirement_grace_seconds = retirement_grace_seconds
        self._clients: OrderedDict[KeyT, ClientT] = OrderedDict()
        self._pending_retirements: dict[threading.Timer, ClientT] = {}
        self._cache_lock = threading.Lock()
        self._build_locks: dict[KeyT, threading.Lock] = {}

    def get_or_build(self, key: KeyT, build: Callable[[], ClientT]) -> ClientT:
        cached_client = self._cached(key)
        if cached_client is not None:
            return cached_client
        with self._build_lock(key):
            cached_client = self._cached(key)
            if cached_client is not None:
                return cached_client
            client = build()
            with self._cache_lock:
                self._clients[key] = client
                self._clients.move_to_end(key)
                while len(self._clients) > self._maximum_entries:
                    _, least_recent_client = self._clients.popitem(last=False)
                    self._schedule_retirement(least_recent_client)
                self._build_locks.pop(key, None)
        return client

    def evict(self, should_evict: Callable[[KeyT], bool]) -> None:
        with self._cache_lock:
            stale_keys = [key for key in self._clients if should_evict(key)]
            for stale_key in stale_keys:
                self._schedule_retirement(self._clients.pop(stale_key))

    def clear(self) -> tuple[ClientT, ...]:
        with self._cache_lock:
            for timer in self._pending_retirements:
                timer.cancel()
            open_clients = (*self._clients.values(), *self._pending_retirements.values())
            self._clients.clear()
            self._pending_retirements.clear()
        if self._retire is not None:
            for client in open_clients:
                self._retire(client)
        return open_clients

    def _schedule_retirement(self, client: ClientT) -> None:
        if self._retire is None:
            return
        timer = threading.Timer(self._retirement_grace_seconds, self._retire_after_grace)
        timer.args = (timer,)
        timer.daemon = True
        self._pending_retirements[timer] = client
        timer.start()

    def _retire_after_grace(self, timer: threading.Timer) -> None:
        with self._cache_lock:
            client = self._pending_retirements.pop(timer, None)
        if client is not None and self._retire is not None:
            self._retire(client)

    def _cached(self, key: KeyT) -> ClientT | None:
        with self._cache_lock:
            if key not in self._clients:
                return None
            self._clients.move_to_end(key)
            return self._clients[key]

    def _build_lock(self, key: KeyT) -> threading.Lock:
        with self._cache_lock:
            return self._build_locks.setdefault(key, threading.Lock())
