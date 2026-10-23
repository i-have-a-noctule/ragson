from typing_extensions import override

from rag_server.infrastructure.connections.schemas import ConnectionDomain


class ConnectionManagementError(Exception):
    pass


class UnknownConnectionError(ConnectionManagementError, KeyError):
    def __init__(self, *, connection_id: str, domain: ConnectionDomain) -> None:
        self.connection_id = connection_id
        self.domain = domain
        super().__init__(connection_id)

    @override
    def __str__(self) -> str:
        return f"unknown {self.domain.value} connection: {self.connection_id}"


class UnknownConnectionTypeError(ConnectionManagementError, ValueError):
    def __init__(self, *, connection_type: str) -> None:
        self.connection_type = connection_type
        super().__init__(f"unknown connection type: {connection_type}")


class InvalidConnectionConfigurationError(ConnectionManagementError, ValueError):
    pass


class MissingApiKeyError(InvalidConnectionConfigurationError):
    def __init__(self, *, connection_id: str, field_name: str) -> None:
        self.connection_id = connection_id
        super().__init__(f"{connection_id} has no {field_name}")


class ReadOnlyConnectionError(ConnectionManagementError):
    def __init__(self, *, connection_id: str) -> None:
        self.connection_id = connection_id
        super().__init__(
            f"connection {connection_id} is read-only; it comes from the environment or is builtin"
        )


class ConnectionStoreError(ConnectionManagementError):
    def __init__(self, *, operation: str, cause: str) -> None:
        self.operation = operation
        super().__init__(f"connection store {operation} failed: {cause}")


class LockedConnectionError(ConnectionManagementError):
    def __init__(self, *, connection_id: str) -> None:
        self.connection_id = connection_id
        super().__init__(
            f"connection {connection_id} is locked; set PROVIDER_SECRETS_MASTER_KEYS or edit it"
        )


class SecretsStorageUnavailableError(ConnectionManagementError):
    pass


class SecretDecryptionError(ConnectionManagementError):
    pass


class ModelCatalogUnavailableError(Exception):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"the model catalog could not be read: {reason}")
