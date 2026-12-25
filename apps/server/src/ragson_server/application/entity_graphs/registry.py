import asyncio
from collections import Counter, OrderedDict
from collections.abc import Callable, Coroutine, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import partial
from uuid import uuid4

from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.entity_graphs.schemas import ExtractionSource
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RESERVATION_LIFETIME = timedelta(minutes=30)
# The texts of an index can take tens of megabytes, so only the last few stay in memory.
MAXIMUM_CACHED_INDEXES = 4


@dataclass(slots=True)
class EntityGraphBuild:
    graph_id: str
    knowledge_base_id: str
    is_running: bool = True
    progress: ProgressUpdate | None = None
    error: str | None = None


@dataclass(frozen=True, slots=True)
class IndexSources:
    """The distinct chunks of an index at one version, by chunk key."""

    index_version: str
    by_key: Mapping[str, ExtractionSource]


@dataclass(frozen=True, slots=True)
class Reservation:
    chunk_keys: frozenset[str]
    expires_at: datetime


@dataclass(slots=True)
class _GraphState:
    # One caller at a time reads what is free and reserves it, so two agents never share a chunk.
    batch_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    reservations: dict[str, Reservation] = field(default_factory=dict[str, Reservation])


def _now() -> datetime:
    return datetime.now(UTC)


class EntityGraphRegistry:
    """The running builds and the reserved batches. A restart drops both: the facts are saved."""

    def __init__(self, *, clock: Callable[[], datetime] = _now) -> None:
        self._clock = clock
        self._builds: dict[str, EntityGraphBuild] = {}
        self._states: dict[str, _GraphState] = {}
        self._sources: OrderedDict[str, IndexSources] = OrderedDict()
        self._running_tasks: set[asyncio.Task[None]] = set()
        self._changing_knowledge_bases: Counter[str] = Counter()

    @property
    def has_running(self) -> bool:
        return bool(self._running_tasks)

    def build_of(self, graph_id: str) -> EntityGraphBuild | None:
        return self._builds.get(graph_id)

    def is_building_any(self, knowledge_base_id: str) -> bool:
        return any(
            build.is_running and build.knowledge_base_id == knowledge_base_id
            for build in self._builds.values()
        )

    @contextmanager
    def index_change(self, knowledge_base_id: str) -> Iterator[None]:
        """Keeps new builds out while an index of the knowledge base is deleted or swapped."""
        self._changing_knowledge_bases[knowledge_base_id] += 1
        try:
            yield
        finally:
            self._changing_knowledge_bases[knowledge_base_id] -= 1

    def is_index_changing(self, knowledge_base_id: str) -> bool:
        return self._changing_knowledge_bases[knowledge_base_id] > 0

    def track(self, build: EntityGraphBuild, work: Coroutine[object, object, None]) -> None:
        self._builds[build.graph_id] = build
        task = asyncio.get_running_loop().create_task(work)
        self._running_tasks.add(task)
        task.add_done_callback(partial(_finish_task, self._running_tasks, build.graph_id))

    def forget(self, graph_id: str) -> None:
        build = self._builds.get(graph_id)
        if build is not None and not build.is_running:
            del self._builds[graph_id]
        self._states.pop(graph_id, None)
        self._sources.pop(graph_id, None)

    def batch_lock(self, graph_id: str) -> asyncio.Lock:
        return self._state_of(graph_id).batch_lock

    def reserved_keys(self, graph_id: str) -> frozenset[str]:
        state = self._state_of(graph_id)
        now = self._clock()
        state.reservations = {
            batch_id: reservation
            for batch_id, reservation in state.reservations.items()
            if reservation.expires_at > now
        }
        return frozenset(
            key for reservation in state.reservations.values() for key in reservation.chunk_keys
        )

    def reserve(self, graph_id: str, chunk_keys: Sequence[str]) -> str:
        batch_id = uuid4().hex
        self._state_of(graph_id).reservations[batch_id] = Reservation(
            chunk_keys=frozenset(chunk_keys), expires_at=self._clock() + RESERVATION_LIFETIME
        )
        return batch_id

    def release(self, graph_id: str, batch_id: str) -> None:
        self._state_of(graph_id).reservations.pop(batch_id, None)

    def cached_sources(self, graph_id: str, index_version: str) -> IndexSources | None:
        sources = self._sources.get(graph_id)
        if sources is None or sources.index_version != index_version:
            return None
        self._sources.move_to_end(graph_id)
        return sources

    def keep_sources(self, graph_id: str, sources: IndexSources) -> None:
        self._sources[graph_id] = sources
        self._sources.move_to_end(graph_id)
        while len(self._sources) > MAXIMUM_CACHED_INDEXES:
            self._sources.popitem(last=False)

    async def wait_for_running(self, timeout_seconds: float) -> None:
        if self._running_tasks:
            await asyncio.wait(set(self._running_tasks), timeout=timeout_seconds)

    async def cancel_running(self) -> None:
        for task in self._running_tasks:
            task.cancel()
        await asyncio.gather(*self._running_tasks, return_exceptions=True)

    def _state_of(self, graph_id: str) -> _GraphState:
        return self._states.setdefault(graph_id, _GraphState())


def _finish_task(
    running_tasks: set[asyncio.Task[None]], graph_id: str, task: asyncio.Task[None]
) -> None:
    running_tasks.discard(task)
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        logger.error("entity_graph_build_task_failed", graph_id=graph_id, error=repr(error))
