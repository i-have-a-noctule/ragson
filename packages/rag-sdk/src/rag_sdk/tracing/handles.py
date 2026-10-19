from abc import ABC, abstractmethod
from typing import final

from typing_extensions import override

from rag_sdk.core.logging import get_logger
from rag_sdk.tracing.errors import TracingError
from rag_sdk.tracing.schemas import ObservationUpdate

logger = get_logger(__name__)

_reported_degraded_operations: set[str] = set()


def report_tracing_degraded(operation: str, error: TracingError) -> None:
    if operation in _reported_degraded_operations:
        return
    _reported_degraded_operations.add(operation)
    logger.warning("tracing_degraded", operation=operation, error=str(error))


class ObservationHandle(ABC):
    @property
    @abstractmethod
    def trace_id(self) -> str | None: ...

    @final
    def update(self, update: ObservationUpdate) -> None:
        try:
            self._update(update)
        except TracingError as error:
            report_tracing_degraded("observation_update", error)

    @abstractmethod
    def _update(self, update: ObservationUpdate) -> None: ...


class NoopObservationHandle(ObservationHandle):
    @property
    @override
    def trace_id(self) -> str | None:
        return None

    @override
    def _update(self, update: ObservationUpdate) -> None:
        return None
