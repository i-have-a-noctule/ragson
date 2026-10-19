from collections.abc import Generator
from contextlib import contextmanager

from typing_extensions import override

from rag_sdk.tracing.base import ObservationContext, TracingRuntime
from rag_sdk.tracing.handles import NoopObservationHandle, ObservationHandle
from rag_sdk.tracing.schemas import (
    GenerationRequest,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)


@contextmanager
def _noop_observation() -> Generator[ObservationHandle, None, None]:
    yield NoopObservationHandle()


class NoopTracingRuntime(TracingRuntime):
    @override
    def _root_observation(self, request: RootObservationRequest) -> ObservationContext:
        return _noop_observation()

    @override
    def _span(self, request: SpanRequest) -> ObservationContext:
        return _noop_observation()

    @override
    def _generation(self, request: GenerationRequest) -> ObservationContext:
        return _noop_observation()

    @override
    def _score(self, score: TraceScore) -> None:
        return None

    @override
    def _flush(self) -> None:
        return None

    @override
    def _shutdown(self) -> None:
        return None
