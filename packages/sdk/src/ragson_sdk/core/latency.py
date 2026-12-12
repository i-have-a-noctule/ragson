from collections.abc import Generator, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter

from ragson_sdk.core.schemas import LatencyComponent

MILLISECONDS_PER_SECOND = 1000
LATENCY_DECIMAL_PLACES = 2


class LatencyRecorder:
    def __init__(self) -> None:
        self._milliseconds_by_component: dict[LatencyComponent, float] = {}

    def add(self, component: LatencyComponent, milliseconds: float) -> None:
        self._milliseconds_by_component[component] = (
            self._milliseconds_by_component.get(component, 0.0) + milliseconds
        )

    def keep_longest(self, branches: Sequence["LatencyRecorder"]) -> None:
        """Adds, per component, the slowest of branches that ran at the same time."""
        components: set[LatencyComponent] = {
            component for branch in branches for component in branch._milliseconds_by_component
        }
        for component in components:
            self.add(
                component,
                max(branch._milliseconds_by_component.get(component, 0.0) for branch in branches),
            )

    def breakdown(self) -> dict[LatencyComponent, float]:
        return {
            component: round(milliseconds, LATENCY_DECIMAL_PLACES)
            for component, milliseconds in self._milliseconds_by_component.items()
        }


_active_recorder: ContextVar[LatencyRecorder | None] = ContextVar(
    "active_latency_recorder", default=None
)


def active_recorder() -> LatencyRecorder | None:
    return _active_recorder.get()


@contextmanager
def recording_latency() -> Generator[LatencyRecorder, None, None]:
    recorder = LatencyRecorder()
    token = _active_recorder.set(recorder)
    try:
        yield recorder
    finally:
        _active_recorder.reset(token)


def record_latency(component: LatencyComponent, milliseconds: float) -> None:
    recorder = _active_recorder.get()
    if recorder is not None:
        recorder.add(component, milliseconds)


def elapsed_milliseconds_since(started: float) -> float:
    return (perf_counter() - started) * MILLISECONDS_PER_SECOND


@contextmanager
def measure_latency(component: LatencyComponent) -> Generator[None, None, None]:
    started = perf_counter()
    try:
        yield
    finally:
        record_latency(component, elapsed_milliseconds_since(started))
