from abc import ABC, abstractmethod
from collections.abc import Sequence
from typing import final

from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.connections.schemas import (
    ConnectionDefault,
    ConnectionDomain,
    ConnectionStatus,
    StoredConnection,
)


class ConnectionStore(ABC):
    @final
    async def prepare(self) -> None:
        """Creates the storage or brings it up to date. The owner awaits it once."""
        await self._prepare()

    @final
    async def list_connections(self, domain: ConnectionDomain) -> tuple[StoredConnection, ...]:
        return tuple(await self._list_connections(domain))

    @final
    async def get_connection(
        self, domain: ConnectionDomain, connection_id: str
    ) -> StoredConnection:
        connection = await self._get_connection(domain, connection_id)
        if connection is None:
            raise UnknownConnectionError(connection_id=connection_id, domain=domain)
        return connection

    @final
    async def insert_connection(self, connection: StoredConnection) -> None:
        await self._insert_connection(connection)

    @final
    async def update_connection(self, connection: StoredConnection) -> None:
        await self._update_connection(connection)

    @final
    async def delete_connection(self, domain: ConnectionDomain, connection_id: str) -> None:
        await self._delete_connection(domain, connection_id)

    @final
    async def replace_encrypted_secrets(self, connection_id: str, encrypted_secrets: bytes) -> None:
        await self._replace_encrypted_secrets(connection_id, encrypted_secrets)

    @final
    async def get_status(self, connection_id: str) -> ConnectionStatus | None:
        return await self._get_status(connection_id)

    @final
    async def list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]:
        return await self._list_statuses(domain)

    @final
    async def save_status(
        self, domain: ConnectionDomain, connection_id: str, status: ConnectionStatus
    ) -> None:
        await self._save_status(domain, connection_id, status)

    @final
    async def list_defaults(self, domain: ConnectionDomain) -> tuple[ConnectionDefault, ...]:
        return tuple(await self._list_defaults(domain))

    @final
    async def save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None:
        await self._save_default(domain, default)

    @final
    async def clear_default(self, domain: ConnectionDomain, slot: str) -> None:
        await self._clear_default(domain, slot)

    @abstractmethod
    async def _prepare(self) -> None: ...

    @abstractmethod
    async def _list_connections(self, domain: ConnectionDomain) -> Sequence[StoredConnection]: ...

    @abstractmethod
    async def _get_connection(
        self, domain: ConnectionDomain, connection_id: str
    ) -> StoredConnection | None: ...

    @abstractmethod
    async def _insert_connection(self, connection: StoredConnection) -> None: ...

    @abstractmethod
    async def _update_connection(self, connection: StoredConnection) -> None: ...

    @abstractmethod
    async def _delete_connection(self, domain: ConnectionDomain, connection_id: str) -> None: ...

    @abstractmethod
    async def _replace_encrypted_secrets(
        self, connection_id: str, encrypted_secrets: bytes
    ) -> None: ...

    @abstractmethod
    async def _get_status(self, connection_id: str) -> ConnectionStatus | None: ...

    @abstractmethod
    async def _list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]: ...

    @abstractmethod
    async def _save_status(
        self, domain: ConnectionDomain, connection_id: str, status: ConnectionStatus
    ) -> None: ...

    @abstractmethod
    async def _list_defaults(self, domain: ConnectionDomain) -> Sequence[ConnectionDefault]: ...

    @abstractmethod
    async def _save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None: ...

    @abstractmethod
    async def _clear_default(self, domain: ConnectionDomain, slot: str) -> None: ...
