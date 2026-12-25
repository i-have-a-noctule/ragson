from abc import ABC, abstractmethod
from collections.abc import Callable, Generator
from contextlib import AbstractContextManager, contextmanager
from functools import partial
from typing import ClassVar, final

from ragson_sdk.tracing.errors import TracingError
from ragson_sdk.tracing.handles import (
    NoopObservationHandle,
    ObservationHandle,
    report_tracing_degraded,
)
from ragson_sdk.tracing.schemas import (
    GenerationRequest,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)

ObservationContext = AbstractContextManager[ObservationHandle]


class TracingRuntime(ABC):
    # False skips work whose only output is a score, such as the scoring of a single question.
    records_scores: ClassVar[bool] = True

    @final
    @contextmanager
    def root_observation(
        self, request: RootObservationRequest
    ) -> Generator[ObservationHandle, None, None]:
        with _guarded(partial(self._root_observation, request), "root_observation") as handle:
            yield handle

    @final
    @contextmanager
    def span(self, request: SpanRequest) -> Generator[ObservationHandle, None, None]:
        with _guarded(partial(self._span, request), "span") as handle:
            yield handle

    @final
    @contextmanager
    def generation(self, request: GenerationRequest) -> Generator[ObservationHandle, None, None]:
        with _guarded(partial(self._generation, request), "generation") as handle:
            yield handle

    @final
    def score(self, score: TraceScore) -> None:
        try:
            self._score(score)
        except TracingError as error:
            report_tracing_degraded("score", error)

    @final
    def flush(self) -> None:
        try:
            self._flush()
        except TracingError as error:
            report_tracing_degraded("flush", error)

    @final
    def shutdown(self) -> None:
        try:
            self._shutdown()
        except TracingError as error:
            report_tracing_degraded("shutdown", error)

    @abstractmethod
    def _root_observation(self, request: RootObservationRequest) -> ObservationContext: ...

    @abstractmethod
    def _span(self, request: SpanRequest) -> ObservationContext: ...

    @abstractmethod
    def _generation(self, request: GenerationRequest) -> ObservationContext: ...

    @abstractmethod
    def _score(self, score: TraceScore) -> None: ...

    @abstractmethod
    def _flush(self) -> None: ...

    @abstractmethod
    def _shutdown(self) -> None: ...


EnteredObservation = tuple[ObservationContext, ObservationHandle]


@contextmanager
def _guarded(
    open_observation: Callable[[], ObservationContext], operation: str
) -> Generator[ObservationHandle, None, None]:
    entered = _entered(open_observation, operation)
    if entered is None:
        yield NoopObservationHandle()
        return
    observation, handle = entered
    try:
        yield handle
    except BaseException as caller_error:
        _exited(observation, operation, caller_error)
        raise
    _exited(observation, operation, None)


def _entered(
    open_observation: Callable[[], ObservationContext], operation: str
) -> EnteredObservation | None:
    try:
        observation = open_observation()
        return observation, observation.__enter__()
    except TracingError as error:
        report_tracing_degraded(f"{operation}_start", error)
        return None


def _exited(
    observation: ObservationContext, operation: str, caller_error: BaseException | None
) -> None:
    try:
        if caller_error is None:
            observation.__exit__(None, None, None)
        else:
            observation.__exit__(type(caller_error), caller_error, caller_error.__traceback__)
    except TracingError as error:
        report_tracing_degraded(f"{operation}_end", error)
