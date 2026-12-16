import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from ragson_sdk.entity_graphs.adjacency import SearchableGraph

MAXIMUM_CACHED_GRAPHS = 4


@dataclass(slots=True)
class _CachedGraph:
    load_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    version: str | None = None
    graph: SearchableGraph | None = None


class EntityGraphCache:
    """The last graphs that a search used. One caller loads a graph, and the others wait for it."""

    def __init__(self) -> None:
        self._cached: OrderedDict[str, _CachedGraph] = OrderedDict()

    async def graph(
        self, graph_id: str, *, version: str, load: Callable[[], Awaitable[SearchableGraph]]
    ) -> SearchableGraph:
        cached = self._cached.setdefault(graph_id, _CachedGraph())
        self._cached.move_to_end(graph_id)
        while len(self._cached) > MAXIMUM_CACHED_GRAPHS:
            self._cached.popitem(last=False)
        async with cached.load_lock:
            if cached.graph is None or cached.version != version:
                cached.graph = await load()
                cached.version = version
            return cached.graph
