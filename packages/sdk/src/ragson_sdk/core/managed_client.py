from abc import abstractmethod
from collections.abc import Generator
from contextlib import contextmanager, suppress
from typing import ClassVar, final

from ragson_sdk.core.component import Component
from ragson_sdk.core.errors import ManagedClientOperationError
from ragson_sdk.tracing.base import TracingRuntime


class ManagedClient(Component):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ()
    operation_error: ClassVar[type[ManagedClientOperationError]] = ManagedClientOperationError

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._closed = False

    @final
    async def connect(self) -> None:
        """Opens the connection and prepares the catalog. The owner awaits it once."""
        try:
            with self._vendor_errors_wrapped("connect", self.operation_error):
                await self._connect()
        except BaseException:
            with suppress(ManagedClientOperationError):
                await self.close()
            raise

    @final
    async def is_reachable(self) -> bool:
        try:
            return await self._ping()
        except self.vendor_errors:
            return False

    @final
    async def server_version(self) -> str | None:
        try:
            return await self._server_version()
        except self.vendor_errors:
            return None

    @final
    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        with self._vendor_errors_wrapped("close", ManagedClientOperationError):
            await self._close()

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

    async def _connect(self) -> None:
        """Override it when the vendor client needs I/O before its first call."""
        return

    @abstractmethod
    async def _ping(self) -> bool: ...

    @abstractmethod
    async def _server_version(self) -> str | None: ...

    @abstractmethod
    async def _close(self) -> None: ...
