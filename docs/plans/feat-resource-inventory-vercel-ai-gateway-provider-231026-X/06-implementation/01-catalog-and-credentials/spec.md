# Catalog and Credentials Implementation

## Overview

This module registers `vercel_ai_gateway` as a provider type with LLM, embedding and rerank capabilities, an API key field and an optional base URL. It also lets one credential field be read from several env variables, so the env connection `env:vercel_ai_gateway` activates from Vercel's, litellm's or the OIDC variable.

## Files to Modify/Create

- `apps/server/src/rag_server/infrastructure/catalogs/schemas.py`: add the member `VERCEL_AI_GATEWAY = "vercel_ai_gateway"` to `ProviderType`, right after `OPENROUTER`.
- `apps/server/src/rag_server/infrastructure/connections/schemas.py`: add `fallback_environment_variables: tuple[str, ...] = ()` to `CredentialFieldSpec`, after `environment_variable`.
- `apps/server/src/rag_server/infrastructure/connections/environment_connections.py`: change `_environment_connection` so that each field takes the first present variable among `(environment_variable, *fallback_environment_variables)`.
- `apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py`:
  - `api_key_field`: add a kw-only `fallback_environment_variables: tuple[str, ...] = ()` and pass it through.
  - `_PROVIDER_SPECS`: add the Vercel spec immediately after the OpenRouter entry. It also defines the order of `GET /providers/types`.
- `.env.example`: in the "Claves nativas de cada proveedor" block, add commented lines. Keep the existing comments in Spanish.

## Implementation Guidelines

Orientative snippets follow.

```python
# environment_connections.py
def _configured_value(field_spec: CredentialFieldSpec, environment: Mapping[str, str]) -> str | None:
    variables = (field_spec.environment_variable, *field_spec.fallback_environment_variables)
    return next((environment[variable] for variable in variables if variable and variable in environment), None)


def _environment_connection(connection_type, spec, environment) -> DiscoveredConnection:
    configured_values = {
        field_spec.name: (field_spec, configured_value)
        for field_spec in spec.credential_fields
        if (configured_value := _configured_value(field_spec, environment)) is not None
    }
    ...  # rest unchanged
```

```python
# provider_catalog.py
VERCEL_AI_GATEWAY_API_BASE_PLACEHOLDER = "https://ai-gateway.vercel.sh/v1"

ProviderTypeSpec(
    provider_type=ProviderType.VERCEL_AI_GATEWAY,
    display_name="Vercel AI Gateway",
    model_routing_prefix=ProviderType.VERCEL_AI_GATEWAY.value,      # litellm provider name
    capabilities=frozenset({LLM, EMBEDDING, RERANK}),
    credential_fields=(
        # Vercel documents AI_GATEWAY_API_KEY; litellm reads VERCEL_AI_GATEWAY_API_KEY; an API key outranks an OIDC token.
        api_key_field(
            "AI_GATEWAY_API_KEY",
            fallback_environment_variables=("VERCEL_AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"),
        ),
        api_base_field(
            "VERCEL_AI_GATEWAY_API_BASE",
            required=False,
            placeholder=VERCEL_AI_GATEWAY_API_BASE_PLACEHOLDER,
        ),
    ),
    environment_activation_variable_sets=(
        ("AI_GATEWAY_API_KEY",),
        ("VERCEL_AI_GATEWAY_API_KEY",),
        ("VERCEL_OIDC_TOKEN",),
    ),
    documentation_url="https://vercel.com/docs/ai-gateway",
    supports_live_model_listing=True,
    model_cost_providers=(ProviderType.VERCEL_AI_GATEWAY.value,),
)
```

- Do **not** set `openrouter_creator`. Benchmark matching for Vercel ids is handled in module 05.
- Do **not** add a `Settings` field for the key. Keys come only from catalog env variables, as for every non-OpenRouter provider.
- `.env.example` lines:
  ```
  # AI_GATEWAY_API_KEY=            # Vercel AI Gateway (también VERCEL_AI_GATEWAY_API_KEY o VERCEL_OIDC_TOKEN)
  # VERCEL_AI_GATEWAY_API_BASE=    # opcional; por defecto https://ai-gateway.vercel.sh/v1
  ```

## Dependencies

None. This is the root module.

## Integration Notes

- `ProviderTypeView.environment_variables` (`application/connections/catalog_views.py:5`) already merges every activation variable, so the UI lists all three names. `CredentialFieldView` keeps showing the primary `environment_variable` only, so the wire is unchanged.
- `credential_field_arguments` (`infrastructure/connections/credentials.py:72`) turns `api_key` and the optional `api_base` into litellm kwargs, and calls `validate_api_base` on the URL. No change is needed there.
- `ensure_api_key` raises `MissingApiKeyError` when a user connection has no key, because the field is required.
- The enum value must equal litellm's `LlmProviders.VERCEL_AI_GATEWAY` (`"vercel_ai_gateway"`), because it doubles as the routing prefix and the cost-map provider.
