from collections.abc import Mapping

from pydantic import SecretStr

from ragson_server.infrastructure.connections.schemas import (
    ENVIRONMENT_CONNECTION_PREFIX,
    ConnectionSource,
    ConnectionTypeSpec,
    CredentialFieldSpec,
    DiscoveredConnection,
)
from ragson_server.infrastructure.connections.secret_cipher import secret_hint

ENVIRONMENT_DISPLAY_SUFFIX = " (env)"


def environment_connection_id(connection_type: str) -> str:
    return f"{ENVIRONMENT_CONNECTION_PREFIX}{connection_type}"


def is_environment_connection_id(connection_id: str) -> bool:
    return connection_id.startswith(ENVIRONMENT_CONNECTION_PREFIX)


def _is_activated(spec: ConnectionTypeSpec, environment: Mapping[str, str]) -> bool:
    return any(
        all(variable in environment for variable in variable_set)
        for variable_set in spec.environment_activation_variable_sets
    )


def _configured_value(
    field_spec: CredentialFieldSpec, environment: Mapping[str, str]
) -> str | None:
    candidate_variables = (
        field_spec.environment_variable,
        *field_spec.fallback_environment_variables,
    )
    return next(
        (
            environment[variable]
            for variable in candidate_variables
            if variable is not None and variable in environment
        ),
        None,
    )


def _environment_connection(
    connection_type: str, spec: ConnectionTypeSpec, environment: Mapping[str, str]
) -> DiscoveredConnection:
    configured_values = {
        field_spec.name: (field_spec, configured_value)
        for field_spec in spec.credential_fields
        if (configured_value := _configured_value(field_spec, environment)) is not None
    }
    return DiscoveredConnection(
        connection_id=environment_connection_id(connection_type),
        connection_type=connection_type,
        display_name=f"{spec.display_name}{ENVIRONMENT_DISPLAY_SUFFIX}",
        source=ConnectionSource.ENVIRONMENT,
        settings={
            field_name: configured_value
            for field_name, (field_spec, configured_value) in configured_values.items()
            if not field_spec.is_secret
        },
        secret_values={
            field_name: SecretStr(configured_value)
            for field_name, (field_spec, configured_value) in configured_values.items()
            if field_spec.is_secret
        },
        secret_hints={
            field_name: secret_hint(field_spec.kind, configured_value)
            for field_name, (field_spec, configured_value) in configured_values.items()
            if field_spec.is_secret
        },
    )


def discover_environment_connections(
    *, catalog: Mapping[str, ConnectionTypeSpec], environment: Mapping[str, str]
) -> tuple[DiscoveredConnection, ...]:
    return tuple(
        _environment_connection(connection_type, spec, environment)
        for connection_type, spec in catalog.items()
        if _is_activated(spec, environment)
    )
