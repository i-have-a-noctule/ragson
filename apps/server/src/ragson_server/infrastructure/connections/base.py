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
    def list_connections(self, domain: ConnectionDomain) -> tuple[StoredConnection, ...]:
        return tuple(self._list_connections(domain))

    @final
    def get_connection(self, domain: ConnectionDomain, connection_id: str) -> StoredConnection:
        connection = self._get_connection(domain, connection_id)
        if connection is None:
            raise UnknownConnectionError(connection_id=connection_id, domain=domain)
        return connection

    @final
    def insert_connection(self, connection: StoredConnection) -> None:
        self._insert_connection(connection)

    @final
    def update_connection(self, connection: StoredConnection) -> None:
        self._update_connection(connection)

    @final
    def delete_connection(self, domain: ConnectionDomain, connection_id: str) -> None:
        self._delete_connection(domain, connection_id)

    @final
    def replace_encrypted_secrets(self, connection_id: str, encrypted_secrets: bytes) -> None:
        self._replace_encrypted_secrets(connection_id, encrypted_secrets)

    @final
    def get_status(self, connection_id: str) -> ConnectionStatus | None:
        return self._get_status(connection_id)

    @final
    def list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]:
        return self._list_statuses(domain)

    @final
    def save_status(
        self, domain: ConnectionDomain, connection_id: str, status: ConnectionStatus
    ) -> None:
        self._save_status(domain, connection_id, status)

    @final
    def list_defaults(self, domain: ConnectionDomain) -> tuple[ConnectionDefault, ...]:
        return tuple(self._list_defaults(domain))

    @final
    def save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None:
        self._save_default(domain, default)

    @final
    def clear_default(self, domain: ConnectionDomain, slot: str) -> None:
        self._clear_default(domain, slot)

    @abstractmethod
    def _list_connections(self, domain: ConnectionDomain) -> Sequence[StoredConnection]: ...

    @abstractmethod
    def _get_connection(
        self, domain: ConnectionDomain, connection_id: str
    ) -> StoredConnection | None: ...

    @abstractmethod
    def _insert_connection(self, connection: StoredConnection) -> None: ...

    @abstractmethod
    def _update_connection(self, connection: StoredConnection) -> None: ...

    @abstractmethod
    def _delete_connection(self, domain: ConnectionDomain, connection_id: str) -> None: ...

    @abstractmethod
    def _replace_encrypted_secrets(self, connection_id: str, encrypted_secrets: bytes) -> None: ...

    @abstractmethod
    def _get_status(self, connection_id: str) -> ConnectionStatus | None: ...

    @abstractmethod
    def _list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]: ...

    @abstractmethod
    def _save_status(
        self, domain: ConnectionDomain, connection_id: str, status: ConnectionStatus
    ) -> None: ...

    @abstractmethod
    def _list_defaults(self, domain: ConnectionDomain) -> Sequence[ConnectionDefault]: ...

    @abstractmethod
    def _save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None: ...

    @abstractmethod
    def _clear_default(self, domain: ConnectionDomain, slot: str) -> None: ...
