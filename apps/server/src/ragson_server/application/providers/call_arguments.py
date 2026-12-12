from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.credentials import (
    credential_field_arguments,
    ensure_api_key,
    environment_only_arguments,
    secret_values_for_redaction,
)
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError

TIMEOUT_ARGUMENT = "timeout"


def routed_model_name(spec: ProviderTypeSpec, capability: ProviderCapability, model: str) -> str:
    prefix = spec.model_routing_prefix_for(capability)
    if prefix is None:
        raise InvalidConnectionConfigurationError(
            f"{spec.provider_type} models have no model routing prefix"
        )
    already_routed = model.startswith(f"{prefix}/")
    return model if already_routed else f"{prefix}/{model}"


def build_litellm_arguments(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str,
    *,
    timeout_seconds: float,
) -> LiteLLMCallArguments:
    spec = provider_type_spec(credentials.connection.provider_type)
    arguments: JsonObject = {
        **credential_field_arguments(spec, credentials),
        **environment_only_arguments(credentials),
    }
    ensure_api_key(spec, credentials, arguments)
    arguments[TIMEOUT_ARGUMENT] = timeout_seconds
    return LiteLLMCallArguments(
        model=routed_model_name(spec, capability, model),
        keyword_arguments=arguments,
        secret_values=secret_values_for_redaction(credentials),
    )
