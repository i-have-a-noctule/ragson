# Model Listing Implementation

## Overview

This module makes `GET /providers/connections/{id}/models` list gateway models per capability:
- from the cached Vercel catalog by default, falling back to litellm's cost map while the cache is empty;
- from the authenticated `/v1/models` call when `live=true`;
- with price, context window, tool calling and benchmarks filled in the same way as for other providers.

## Files to Modify/Create

- `apps/server/src/rag_server/application/providers/model_listing.py`:
  - `_provider_model_ids` (`:192`): add a Vercel branch before the litellm fallback.
  - `list_models` (`:357`): add a new kw-only parameter `vercel_ai_gateway_catalog: VercelAIGatewayCatalog` and a Vercel catalog-options branch.
  - `list_connection_models` (`:384`): add the same parameter and forward it.
  - `_with_metadata` (`:347`): take `vercel_ai_gateway_catalog` and fill missing fields.
  - `_bundled_benchmark` (`:339`): also strip the creator prefix for Vercel.
  - New helpers: `_vercel_catalog_options` and `_with_vercel_ai_gateway_metadata`.
- `apps/server/src/rag_server/application/providers/benchmark_matching.py` (`:9` `openrouter_model_ids`): add a Vercel pass-through with creator aliases.
- Callers that must pass `vercel_ai_gateway_catalog=`:
  - `api/providers/router.py` (module 04 wires it).
  - Every `list_models(` call in `apps/server/tests/test_benchmark_matching.py` and `apps/server/tests/test_model_listing.py`. Pass `VercelAIGatewayCatalog()`, because the signature change otherwise breaks them.

## Implementation Guidelines

Orientative snippets follow.

```python
# _provider_model_ids: live ids
if spec.provider_type is ProviderType.VERCEL_AI_GATEWAY and isinstance(api_key, str):
    model_type = VERCEL_MODEL_TYPE_BY_CAPABILITY.get(capability)
    if model_type is not None:
        api_base = listing_arguments.get(API_BASE_ARGUMENT)
        return fetch_vercel_ai_gateway_model_ids(
            api_key=api_key,
            api_base=api_base if isinstance(api_base, str) else VERCEL_AI_GATEWAY_API_BASE,
            model_type=model_type,
            timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
        )
```

`API_BASE_ARGUMENT = "api_base"` already appears inline in `LIVE_LISTING_ARGUMENTS`. Name it once and reuse it there.

```python
def _vercel_catalog_options(capability, catalog: VercelAIGatewayCatalog) -> list[ProviderModelOption]:
    model_type = VERCEL_MODEL_TYPE_BY_CAPABILITY.get(capability)
    return [
        _vercel_catalog_option(model, capability)          # source="catalog", fields from VercelAIGatewayModelInfo
        for model in sorted(catalog.models.values(), key=attrgetter("model_id"))
        if model.model_type == model_type
    ]


# list_models
vercel_catalog_options = (
    _vercel_catalog_options(capability, vercel_ai_gateway_catalog)
    if spec.provider_type is ProviderType.VERCEL_AI_GATEWAY and not live
    else []
)
if spec.provider_type is ProviderType.LOCAL: ...
elif openrouter_catalog_options: ...
elif vercel_catalog_options:
    options = vercel_catalog_options
else:
    ...  # unchanged: live (if requested) + litellm cost-map catalog; covers Vercel live and the empty-cache fallback
return [_with_metadata(option, spec, openrouter_catalog, vercel_ai_gateway_catalog) for option in options]
```

```python
def _with_vercel_ai_gateway_metadata(option, spec, catalog) -> ProviderModelOption:
    model = catalog.models.get(option.model) if spec.provider_type is ProviderType.VERCEL_AI_GATEWAY else None
    if model is None:
        return option
    return option.model_copy(update={
        "context_window_tokens": option.context_window_tokens or model.context_window_tokens,
        "input_cost_per_million_tokens": _first_known(option.input_cost_per_million_tokens, model.input_cost_per_million_tokens),
        "output_cost_per_million_tokens": _first_known(option.output_cost_per_million_tokens, model.output_cost_per_million_tokens),
        "supports_tool_calling": _first_known(option.supports_tool_calling, model.supports_tool_calling),
    })
```

`_first_known(a, b)` returns `a if a is not None else b`. A `0.0` price must survive, so do not use `or` for prices or booleans.

- `_vercel_catalog_option` sets `supports_tool_calling` only for `ProviderCapability.LLM`, and `None` for embedding and rerank, matching how litellm options leave it empty.
- For rerank, the catalog's `pricing.input` / `pricing.output` are token prices and may be absent. Put them in the per-million fields only when present, and never invent `cost_per_thousand_queries`.

```python
# benchmark_matching.py
# Vercel and OpenRouter both name models creator/model; a few creators use different slugs.
VERCEL_TO_OPENROUTER_CREATOR = {"xai": "x-ai", "meta": "meta-llama", "mistral": "mistralai", "alibaba": "qwen"}


def openrouter_model_ids(spec, model) -> tuple[str, ...]:
    if spec.provider_type is ProviderType.OPENROUTER:
        return (model,)
    if spec.provider_type is ProviderType.VERCEL_AI_GATEWAY:
        creator, _, bare_model = model.partition("/")
        aliased_creator = VERCEL_TO_OPENROUTER_CREATOR.get(creator, creator)
        return tuple(dict.fromkeys((model, f"{aliased_creator}/{bare_model}")))
    ...  # unchanged
```

During implementation, check the alias map against a few real `/v1/models` creator slugs. Keep only aliases that actually differ from OpenRouter's.

```python
# _bundled_benchmark
strips_creator = spec.provider_type in {ProviderType.OPENROUTER, ProviderType.VERCEL_AI_GATEWAY}
if benchmark is not None or not strips_creator:
    return benchmark
```

- Leave `_with_openrouter_price` OpenRouter-only. Vercel prices come from the Vercel catalog.
- `tool_calling_support()` stays unchanged (user decision). It already resolves `vercel_ai_gateway/<id>` through `_model_cost_ids`.

## Dependencies

- Module 01: the enum and the spec (`supports_live_model_listing=True`, `model_cost_providers`).
- Module 04: `VercelAIGatewayCatalog`, `fetch_vercel_ai_gateway_model_ids`, `VERCEL_MODEL_TYPE_BY_CAPABILITY`, `VERCEL_AI_GATEWAY_API_BASE`.

## Integration Notes

- `fetch_live_model_ids` already wraps every failure into a redacted `LiveModelListingError`, which the router maps to 502. The new branch inherits that, including the `EMPTY_LIVE_LISTING_ERROR` check.
- `connection_testing._capability_check` calls `fetch_live_model_ids` when no model is known for a capability. With this branch, an invalid key fails the probe (see the risk on `include_availability`).
- `_bare_model_id` strips `vercel_ai_gateway/` from litellm map ids, so catalog, live and litellm ids all share the bare `creator/model` key.
- Frontend `ProviderModelOption` fields are unchanged, so the wire is unchanged.
