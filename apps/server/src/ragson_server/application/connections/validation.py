from collections.abc import Mapping

from ragson_server.infrastructure.connections.credentials import (
    normalized_model_ids,
    normalized_model_prices,
    parse_service_account_credentials,
    validate_api_base,
)
from ragson_server.infrastructure.connections.embedded_folders import (
    EMBEDDED_FOLDER_FIELD,
    validated_folder_name,
)
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.connections.schemas import (
    ConnectionTypeSpec,
    CredentialFieldKind,
    CredentialFieldSpec,
)

NUMERIC_SETTING_NAMES = frozenset({"port", "grpc_port"})


def _validated_setting_value(field_spec: CredentialFieldSpec, trimmed_value: str) -> str:
    if field_spec.kind is CredentialFieldKind.URL:
        return validate_api_base(trimmed_value)
    if field_spec.kind is CredentialFieldKind.MODEL_LIST:
        return normalized_model_ids(trimmed_value)
    if field_spec.kind is CredentialFieldKind.MODEL_PRICES:
        return normalized_model_prices(trimmed_value)
    if field_spec.name == EMBEDDED_FOLDER_FIELD:
        return validated_folder_name(trimmed_value)
    is_invalid_number = field_spec.name in NUMERIC_SETTING_NAMES and not trimmed_value.isdigit()
    if is_invalid_number:
        raise InvalidConnectionConfigurationError(f"'{field_spec.name}' must be a whole number")
    return trimmed_value


def validated_setting_values(
    spec: ConnectionTypeSpec, connection_type: str, settings: Mapping[str, str]
) -> dict[str, str]:
    validated_settings: dict[str, str] = {}
    for field_name, field_value in settings.items():
        field_spec = spec.credential_field(field_name)
        if field_spec is None or field_spec.is_secret:
            raise InvalidConnectionConfigurationError(
                f"'{field_name}' is not a setting of {connection_type}"
            )
        trimmed_value = field_value.strip()
        if trimmed_value:
            validated_settings[field_name] = _validated_setting_value(field_spec, trimmed_value)
    return validated_settings


def secret_field(
    spec: ConnectionTypeSpec, connection_type: str, field_name: str
) -> CredentialFieldSpec:
    field_spec = spec.credential_field(field_name)
    if field_spec is None or not field_spec.is_secret:
        raise InvalidConnectionConfigurationError(
            f"'{field_name}' is not a secret of {connection_type}"
        )
    return field_spec


def validated_secret_values(
    spec: ConnectionTypeSpec, connection_type: str, secrets: Mapping[str, str]
) -> dict[str, str]:
    for field_name, secret_value in secrets.items():
        field_spec = secret_field(spec, connection_type, field_name)
        if field_spec.kind is CredentialFieldKind.JSON_SECRET:
            parse_service_account_credentials(secret_value)
    return {field_name: secret.strip() for field_name, secret in secrets.items() if secret.strip()}


def ensure_required_fields(
    spec: ConnectionTypeSpec,
    connection_type: str,
    settings: Mapping[str, str],
    secret_names: set[str],
) -> None:
    missing_fields = [
        field_spec.name
        for field_spec in spec.credential_fields
        if field_spec.required
        and field_spec.name not in settings
        and field_spec.name not in secret_names
    ]
    if missing_fields:
        raise InvalidConnectionConfigurationError(
            f"{connection_type} requires: {', '.join(missing_fields)}"
        )


def ensure_clearable(
    spec: ConnectionTypeSpec, connection_type: str, cleared_fields: set[str]
) -> None:
    for field_name in cleared_fields:
        if secret_field(spec, connection_type, field_name).required:
            raise InvalidConnectionConfigurationError(
                f"'{field_name}' is required and cannot be cleared"
            )
