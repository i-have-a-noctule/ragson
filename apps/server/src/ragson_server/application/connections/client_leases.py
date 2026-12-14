from types import TracebackType
from typing import Self

from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import ManagedClientOperationError
from ragson_sdk.core.managed_client import ManagedClient
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


async def close_quietly(client: ManagedClient) -> None:
    try:
        await client.close()
    except ManagedClientOperationError as error:
        logger.warning("infrastructure_client_close_failed", error=str(error))


class LeasedClient[ClientT: ManagedClient]:
    """A shared client that closes when it is retired and its last holder releases it."""

    def __init__(self, client: ClientT) -> None:
        self._client = client
        self._holder_count = 0
        self._is_retired = False

    @property
    def client(self) -> ClientT:
        return self._client

    def hold(self) -> None:
        self._holder_count += 1

    async def release(self) -> None:
        self._holder_count -= 1
        await self._close_if_unused()

    async def retire(self) -> None:
        self._is_retired = True
        await self._close_if_unused()

    async def _close_if_unused(self) -> None:
        if self._is_retired and self._holder_count == 0:
            await close_quietly(self._client)


class ClientLeases:
    """The clients that one request or one job uses."""

    def __init__(self) -> None:
        self._held: list[LeasedClient[ManagedClient]] = []

    def hold[ClientT: ManagedClient](self, leased: LeasedClient[ClientT]) -> ClientT:
        leased.hold()
        self._held.append(leased)
        return leased.client

    def fork(self) -> "ClientLeases":
        """Leases for a job that outlives the request that started it."""
        job_leases = ClientLeases()
        for leased in self._held:
            job_leases.hold(leased)
        return job_leases

    async def release_all(self) -> None:
        if self._held:
            await finish_before_cancel(self._release_each())

    async def _release_each(self) -> None:
        while self._held:
            await self._held.pop().release()

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        error_type: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.release_all()
