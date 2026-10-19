from abc import ABC, abstractmethod
from typing import ClassVar

from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.noop import NoopTracingRuntime


class Component(ABC):
    family: ClassVar[str]

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    def span_name(self, operation: str) -> str:
        return f"{self.family}.{operation}"


class ModelBackedComponent(Component):
    @property
    @abstractmethod
    def model_name(self) -> str: ...
