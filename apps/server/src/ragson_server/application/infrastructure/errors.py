from ragson_server.infrastructure.catalogs.schemas import InfrastructureKind


class InfrastructureError(Exception):
    pass


class DatabaseCopyInProgressError(InfrastructureError):
    def __init__(self, *, source_connection_id: str, target_connection_id: str) -> None:
        self.source_connection_id = source_connection_id
        self.target_connection_id = target_connection_id
        super().__init__(
            f"a database copy from {source_connection_id} to {target_connection_id} is still "
            "running; wait for it to finish"
        )


class MissingInfrastructureConnectionError(InfrastructureError):
    def __init__(self, *, kind: InfrastructureKind) -> None:
        self.kind = kind
        super().__init__(f"no {kind} connection is configured; add one in Infrastructure")


class ActiveInfrastructureConnectionError(InfrastructureError):
    def __init__(self, *, connection_id: str, kind: InfrastructureKind) -> None:
        self.connection_id = connection_id
        self.kind = kind
        super().__init__(f"connection {connection_id} is active for {kind}; activate another first")


class InfrastructureKindMismatchError(InfrastructureError, ValueError):
    def __init__(self, *, connection_id: str, kind: InfrastructureKind) -> None:
        self.connection_id = connection_id
        self.kind = kind
        super().__init__(f"connection {connection_id} is not a {kind} connection")


class InfrastructureUnavailableError(InfrastructureError):
    pass


class UnsupportedInfrastructureVersionError(InfrastructureError):
    def __init__(self, *, server_product: str, found_version: str, minimum_version: str) -> None:
        self.server_product = server_product
        self.found_version = found_version
        self.minimum_version = minimum_version
        super().__init__(
            f"{server_product} {found_version} is older than the minimum supported "
            f"{minimum_version}; upgrade the server"
        )


class InfrastructureVersionNotSupportedError(InfrastructureError):
    def __init__(self, *, connection_id: str) -> None:
        self.connection_id = connection_id
        super().__init__(
            f"connection {connection_id} runs an unsupported server version; "
            "upgrade it and test it again"
        )
