from ragson_server.application.connections.schemas import CredentialFieldView
from ragson_server.infrastructure.connections.schemas import ConnectionTypeSpec


def environment_variables(spec: ConnectionTypeSpec) -> list[str]:
    activation_variables = [
        variable
        for variable_set in spec.environment_activation_variable_sets
        for variable in variable_set
    ]
    field_variables = [
        field_spec.environment_variable
        for field_spec in spec.credential_fields
        if field_spec.environment_variable
    ]
    return list(dict.fromkeys([*activation_variables, *field_variables]))


def credential_field_views(spec: ConnectionTypeSpec) -> list[CredentialFieldView]:
    return [
        CredentialFieldView(
            name=field_spec.name,
            label=field_spec.label,
            kind=field_spec.kind,
            required=field_spec.required,
            environment_variable=field_spec.environment_variable,
            placeholder=field_spec.placeholder,
        )
        for field_spec in spec.credential_fields
    ]
