from abc import abstractmethod
from collections.abc import Generator
from contextlib import contextmanager
from typing import ClassVar, final

from ragson_sdk.core.component import Component
from ragson_sdk.core.errors import ManagedClientOperationError
from ragson_sdk.tracing.base import TracingRuntime


class ManagedClient(Component):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ()

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._closed = False

    @final
    def is_reachable(self) -> bool:
        try:
            return self._ping()
        except self.vendor_errors:
            return False

    @final
    def server_version(self) -> str | None:
        try:
            return self._server_version()
        except self.vendor_errors:
            return None

    @final
    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        with self._vendor_errors_wrapped("close", ManagedClientOperationError):
            self._close()

    @contextmanager
    def _vendor_errors_wrapped(
        self, operation: str, error_type: type[ManagedClientOperationError]
    ) -> Generator[None, None, None]:
        try:
            yield
        except self.vendor_errors as error:
            raise error_type(
                client=type(self).__name__, operation=operation, cause=str(error)
            ) from error

    @abstractmethod
    def _ping(self) -> bool: ...

    @abstractmethod
    def _server_version(self) -> str | None: ...

    @abstractmethod
    def _close(self) -> None: ...
