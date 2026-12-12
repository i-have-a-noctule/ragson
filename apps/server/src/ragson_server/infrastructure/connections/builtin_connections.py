from ragson_server.infrastructure.connections.schemas import (
    BUILTIN_CONNECTION_PREFIX,
    ConnectionSource,
    DiscoveredConnection,
)


def builtin_connection_id(name: str) -> str:
    return f"{BUILTIN_CONNECTION_PREFIX}{name}"


def is_builtin_connection_id(connection_id: str) -> bool:
    return connection_id.startswith(BUILTIN_CONNECTION_PREFIX)


def builtin_connection(
    *, name: str, connection_type: str, display_name: str, settings: dict[str, str]
) -> DiscoveredConnection:
    return DiscoveredConnection(
        connection_id=builtin_connection_id(name),
        connection_type=connection_type,
        display_name=display_name,
        source=ConnectionSource.BUILTIN,
        settings=settings,
    )
