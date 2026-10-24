# Model Catalog Implementation

## Overview

This module adds a server-side reader for the gateway's `GET /v1/models` and an in-memory cache that refreshes it off the request path. The catalog read is public and returns every model with its type, context window, price and tool-calling tag. The id read is authenticated and checks the connection's key.

## Files to Modify/Create

- `apps/server/src/rag_server/infrastructure/connections/schemas.py`: add `VercelAIGatewayModelInfo(FrozenModel)` next to `OpenRouterModelInfo` (`:161`).
- `apps/server/src/rag_server/infrastructure/connections/vercel_ai_gateway_models.py` (new). It exports:
  - `VERCEL_AI_GATEWAY_API_BASE`
  - `VERCEL_MODEL_TYPE_BY_CAPABILITY`
  - `fetch_vercel_ai_gateway_model_catalog(*, timeout_seconds: float) -> tuple[VercelAIGatewayModelInfo, ...]`
  - `fetch_vercel_ai_gateway_model_ids(*, api_key: str, api_base: str, model_type: str, timeout_seconds: float) -> list[str]`
- `apps/server/src/rag_server/application/providers/schemas.py`: add `VercelAIGatewayCatalog(FrozenModel)` next to `OpenRouterCatalog` (`:99`).
- `apps/server/src/rag_server/application/providers/vercel_ai_gateway_catalog.py` (new). It exports `EMPTY_VERCEL_AI_GATEWAY_CATALOG` and `VercelAIGatewayCatalogCache`.
- `apps/server/src/rag_server/config.py`: add `fetch_vercel_ai_gateway_catalog: bool = True` next to `fetch_live_model_benchmarks` (`:69`).
- `apps/server/tests/conftest.py:233`: add `"fetch_vercel_ai_gateway_catalog": False` to the harness settings so tests never reach the network.
- `apps/server/src/rag_server/composition.py`:
  - Getter `get_vercel_ai_gateway_catalog_cache(request) -> VercelAIGatewayCatalogCache`, next to `get_openrouter_catalog_cache` (`:456`).
  - `app.state.vercel_ai_gateway_catalog = VercelAIGatewayCatalogCache(...)`, next to `:598`.
  - Conditional warm-up next to `:623`.
- `apps/server/src/rag_server/api/providers/router.py:158-178`: add the dependency `vercel_ai_gateway_catalog: VercelAIGatewayCatalogCache = Depends(get_vercel_ai_gateway_catalog_cache)` and pass `vercel_ai_gateway_catalog=vercel_ai_gateway_catalog.catalog()` to `list_connection_models`.

## Implementation Guidelines

Orientative snippets follow.

```python
# vercel_ai_gateway_models.py
VERCEL_AI_GATEWAY_API_BASE = "https://ai-gateway.vercel.sh/v1"
VERCEL_AI_GATEWAY_MODEL_CATALOG_URL = f"{VERCEL_AI_GATEWAY_API_BASE}/models"
MODELS_PATH = "/models"
# Asking for availability makes /models authenticate, so a live listing also checks the key.
INCLUDE_AVAILABILITY_PARAMETER = "include_availability"
TOOL_USE_TAG = "tool-use"
TOKENS_PER_MILLION = 1_000_000
# /models names each kind of model by "type".
VERCEL_MODEL_TYPE_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "language",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "reranking",
}


class _VercelPricing(BaseModel):
    model_config = ConfigDict(frozen=True)          # extra fields (cache tiers, ...) ignored by default
    input: str | None = None
    output: str | None = None


class _VercelModel(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: str
    type: str | None = None
    context_window: int | None = None
    tags: tuple[str, ...] | None = None
    pricing: _VercelPricing | None = None


class _VercelModelList(BaseModel):
    model_config = ConfigDict(frozen=True)
    data: tuple[_VercelModel, ...]


def _model_info(model: _VercelModel) -> VercelAIGatewayModelInfo:
    pricing = model.pricing or _VercelPricing()
    return VercelAIGatewayModelInfo(
        model_id=model.id,
        model_type=model.type or "",
        context_window_tokens=model.context_window,
        input_cost_per_million_tokens=_per_million(pricing.input),
        output_cost_per_million_tokens=_per_million(pricing.output),
        supports_tool_calling=None if model.tags is None else TOOL_USE_TAG in model.tags,
    )


def fetch_vercel_ai_gateway_model_catalog(*, timeout_seconds: float) -> tuple[VercelAIGatewayModelInfo, ...]:
    try:
        response = httpx.get(VERCEL_AI_GATEWAY_MODEL_CATALOG_URL, timeout=timeout_seconds)
        response.raise_for_status()
        model_list = _VercelModelList.model_validate_json(response.content)
    except (httpx.HTTPError, ValidationError) as error:
        raise ModelCatalogUnavailableError(reason=str(error)) from error
    return tuple(_model_info(model) for model in model_list.data)


def fetch_vercel_ai_gateway_model_ids(*, api_key: str, api_base: str, model_type: str, timeout_seconds: float) -> list[str]:
    response = httpx.get(
        f"{api_base.rstrip('/')}{MODELS_PATH}",
        params={INCLUDE_AVAILABILITY_PARAMETER: "true"},
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=timeout_seconds,
    )
    response.raise_for_status()
    model_list = _VercelModelList.model_validate_json(response.content)
    return [model.id for model in model_list.data if model.type == model_type]
```

- `_per_million` follows `openrouter_models._per_million`: parse the decimal string, and return `None` on a missing or unparseable value. The gateway has no `-1` sentinel, so there is no dynamic-price branch.
- `VERCEL_MODEL_TYPE_BY_CAPABILITY` keys on `ProviderCapability`, imported from `infrastructure/catalogs/schemas.py`. That is an infrastructure → infrastructure import, which is allowed.
- **Verify once during implementation** that `?include_availability=true` with a wrong key returns 401/403 (risk table). If it returns 200, call an authenticated `GET {api_base}/credits` first, `raise_for_status()`, then list.

```python
# vercel_ai_gateway_catalog.py: copy OpenRouterCatalogCache, renaming:
#   OpenRouterCatalog -> VercelAIGatewayCatalog, OpenRouterModelInfo -> VercelAIGatewayModelInfo,
#   fetch_openrouter_model_catalog -> fetch_vercel_ai_gateway_model_catalog,
#   thread name "vercel-ai-gateway-catalog-refresh", log event "vercel_ai_gateway_catalog_unavailable".
# Drop the Artificial Analysis comment line; keep the "off the request path" one.
```

```python
# composition.py
app.state.vercel_ai_gateway_catalog = VercelAIGatewayCatalogCache(
    refresh_after=timedelta(hours=settings.model_catalog_refresh_hours),
    retry_after=MODEL_CATALOG_RETRY_AFTER,
    timeout_seconds=MODEL_CATALOG_TIMEOUT_SECONDS,
    enabled=settings.fetch_vercel_ai_gateway_catalog,
)
...
app.state.openrouter_catalog.warm_up()
if _has_vercel_ai_gateway_connection(app):
    app.state.vercel_ai_gateway_catalog.warm_up()


def _has_vercel_ai_gateway_connection(app: FastAPI) -> bool:
    connections = overridden_provider(app, get_provider_connection_service)()
    return any(view.provider_type is ProviderType.VERCEL_AI_GATEWAY for view in connections.list_connections())
```

Otherwise the cache fills lazily on the first Vercel listing, because `catalog()` triggers the refresh.

## Dependencies

- Module 01 (`ProviderType`, `ProviderCapability`).
- `httpx` and `pydantic` are already server dependencies.

## Integration Notes

- Module 05 consumes `VercelAIGatewayCatalog.models: dict[str, VercelAIGatewayModelInfo]`, keyed by the bare gateway id (`anthropic/claude-sonnet-5`), and `fetch_vercel_ai_gateway_model_ids` / `VERCEL_MODEL_TYPE_BY_CAPABILITY`.
- `catalog()` never blocks and returns `EMPTY_VERCEL_AI_GATEWAY_CATALOG` when disabled or not yet fetched.
- The catalog is not persisted and needs no retention rule, but keeping it in memory matches the OpenRouter cache.
