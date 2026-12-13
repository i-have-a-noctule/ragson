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

    def keep_longest(
        self, branches: Sequence["LatencyRecorder"], *, wall_milliseconds: float
    ) -> None:
        """Adds, per component, the slowest of branches that ran at the same time.

        Branches record different components at the same time, so their slowest values can sum
        to more than the group took; they are then scaled down to add up to its wall time.
        """
        components: set[LatencyComponent] = {
            component for branch in branches for component in branch._milliseconds_by_component
        }
        longest: dict[LatencyComponent, float] = {
            component: max(
                branch._milliseconds_by_component.get(component, 0.0) for branch in branches
            )
            for component in components
        }
        longest_total = sum(longest.values())
        scale = wall_milliseconds / longest_total if longest_total > wall_milliseconds else 1.0
        for component, milliseconds in longest.items():
            self.add(component, milliseconds * scale)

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


class _OpenMeasure:
    def __init__(self, component: LatencyComponent) -> None:
        self.component = component
        self.started = perf_counter()


_open_measure: ContextVar[_OpenMeasure | None] = ContextVar("open_latency_measure", default=None)


@contextmanager
def measure_latency(component: LatencyComponent) -> Generator[None, None, None]:
    measure = _OpenMeasure(component)
    token = _open_measure.set(measure)
    try:
        yield
    finally:
        _open_measure.reset(token)
        record_latency(component, elapsed_milliseconds_since(measure.started))


def start_measure_here(component: LatencyComponent) -> None:
    """Moves the start of the open measure of component to now.

    A local model calls it from its pool thread, so the wait for the thread is not counted as
    its work. run_blocking copies the context, so the thread sees the measure that is open.
    """
    measure = _open_measure.get()
    if measure is not None and measure.component == component:
        measure.started = perf_counter()
