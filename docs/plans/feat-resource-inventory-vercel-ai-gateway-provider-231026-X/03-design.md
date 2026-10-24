# Technical Design

Paths: `S` = `apps/server/src/rag_server`, `SDK` = `packages/rag-sdk/src/rag_sdk`, `WEB` = `apps/web-frontend-ui`.

## Architecture Decisions

1. **New `ProviderType.VERCEL_AI_GATEWAY = "vercel_ai_gateway"`** with an explicit `ProviderTypeSpec`. It is not built through `_api_key_provider`, because it needs two fields and three activation sets. Its value equals litellm's provider name, so `model_routing_prefix="vercel_ai_gateway"` and `model_cost_providers=("vercel_ai_gateway",)`.
2. **LLM and embedding reuse `LiteLLMLanguageModel` / `LiteLLMEmbeddingModel` unchanged.** `routed_model_name` produces `vercel_ai_gateway/<creator>/<model>`. litellm resolves the base URL itself (default `https://ai-gateway.vercel.sh/v1`) unless the connection sets `api_base`. Cost, retries, error translation and agents (`LanguageModelAgentModel`) work as they do for every other litellm provider.
3. **Rerank uses a new `VercelAIGatewayReranker(Reranker)`** in `SDK/integrations/vercel_ai_gateway/reranker.py`, with `name = RerankerName.PROVIDER`. It posts to `{origin}/v2/rerank`, where `origin = api_base.rstrip("/").removesuffix("/v1")`. The gateway serves rerank only on its Cohere-compatible paths.
4. **Decision is not a capability.** The `decision` role on this connection is invalid in `validate_selection`, and `_environment_default` skips it for the default connection. That is existing behaviour for capability-less roles.
5. **Credential env fallbacks are a generic addition.** `CredentialFieldSpec` gains `fallback_environment_variables: tuple[str, ...] = ()`. Env discovery reads the first variable present among `(environment_variable, *fallback_environment_variables)`. The wire type `CredentialFieldView` is unchanged. `ProviderTypeView.environment_variables` already lists every activation variable.
6. **Vercel model catalog.** Infrastructure fetchers live in `S/infrastructure/connections/vercel_ai_gateway_models.py`. The application cache is `S/application/providers/vercel_ai_gateway_catalog.py`, a copy of `OpenRouterCatalogCache`, and its catalog DTO is in `S/application/providers/schemas.py`. The cache is held in `app.state.vercel_ai_gateway_catalog` and injected into the models route.
7. **Model listing.** These Vercel branches go in `S/application/providers/model_listing.py`:
   - In `_provider_model_ids`, live ids come from the authenticated fetcher.
   - In `list_models`, non-live options come from the cache, or from litellm's map while the cache is empty.
   - In `_with_metadata`, missing context window, price and tool-calling values are filled from the cache entry.
8. **Benchmarks** reuse the OpenRouter machinery. `openrouter_model_ids` returns the Vercel id plus a creator-aliased variant, and `_bundled_benchmark` strips the creator prefix for Vercel as well.

## Patterns & Conventions

- Mirror `SDK/integrations/openrouter/reranker.py` for the reranker: module-level `httpx.post`, the `_post_with_retries` loop, `_is_transient`, `_backoff_seconds`, 401/403 → `RerankingAuthenticationError`, other failures → `RerankingFailedError`, `redact_secrets`, and `unit_interval(result.relevance_score)`.
- Mirror `SDK/integrations/openrouter/schemas.py` for the response models: `BaseModel` with `ConfigDict(frozen=True, extra="ignore")`.
- Mirror `S/infrastructure/connections/openrouter_models.py` for the fetchers: private frozen pydantic wire models, `_per_million`, and `ModelCatalogUnavailableError(reason=...)` wrapping `(httpx.HTTPError, ValidationError)` in the catalog fetch. The authenticated id fetch calls `raise_for_status()` and lets `model_listing.fetch_live_model_ids` wrap errors into a redacted `LiveModelListingError`. That wrapping already exists.
- Mirror `S/application/providers/openrouter_catalog.py` for the cache, including the comment explaining the off-request-path refresh. Log `logger.warning("vercel_ai_gateway_catalog_unavailable", error=error.reason)`.
- Mirror `OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY` with `VERCEL_MODEL_TYPE_BY_CAPABILITY`, a constant in `vercel_ai_gateway_models.py`, because it is a wire contract with Vercel.
- Spell names out: `vercel_ai_gateway_catalog`, never `vag_catalog`. No `cast`, no `getattr`, no `except Exception`.
- Frontend: data-only edits in `WEB/src/features/providers/model/`. `schema.gen.ts` is regenerated with `pnpm --filter web-frontend-ui generate:api`, never edited by hand.
- AGENTS.md "Adding a new implementation" applies: step 4 for the extra, step 5 for the factory and catalog. Step 6 does not apply: `httpx` is not a forbidden vendor SDK, so `.importlinter` is unchanged. Step 7 (repo rule): tests follow the repo's existing conventions; they are outside this plan's scope.

## Dependencies

- `litellm==1.105.1`, already pinned. It provides `vercel_ai_gateway` chat and embedding transformations and 99 cost-map entries (93 chat, 6 embedding). No bump.
- `httpx>=0.28.1`, already in the lock, for the new SDK extra `vercel_ai_gateway`.
- New SDK extra, added through the CLI and never by hand-editing:
  `uv add --package rag-sdk --optional vercel_ai_gateway "httpx>=0.28.1"`. Then add `vercel_ai_gateway` to the `all` extra in `packages/rag-sdk/pyproject.toml`, the same way `openrouter` is listed there.

## Integration Points

| Where | Change |
|---|---|
| `S/infrastructure/catalogs/schemas.py:15` `ProviderType` | add `VERCEL_AI_GATEWAY = "vercel_ai_gateway"` after `OPENROUTER` |
| `S/infrastructure/catalogs/provider_catalog.py:18` `api_key_field` | new kw-only `fallback_environment_variables: tuple[str, ...] = ()` |
| `S/infrastructure/catalogs/provider_catalog.py:68` `_PROVIDER_SPECS` | new spec right after the OpenRouter entry |
| `S/infrastructure/connections/schemas.py:44` `CredentialFieldSpec` | new field `fallback_environment_variables` |
| `S/infrastructure/connections/environment_connections.py:31` `_environment_connection` | read the first present variable |
| `S/application/providers/factory.py:122` `build_reranker` | `VERCEL_AI_GATEWAY` → `_vercel_ai_gateway_reranker` |
| `S/infrastructure/connections/vercel_ai_gateway_models.py` (new) | `fetch_vercel_ai_gateway_model_catalog`, `fetch_vercel_ai_gateway_model_ids` |
| `S/infrastructure/connections/schemas.py:161` (next to `OpenRouterModelInfo`) | `VercelAIGatewayModelInfo` |
| `S/application/providers/schemas.py:99` (next to `OpenRouterCatalog`) | `VercelAIGatewayCatalog` |
| `S/application/providers/vercel_ai_gateway_catalog.py` (new) | `VercelAIGatewayCatalogCache` |
| `S/config.py:69` | `fetch_vercel_ai_gateway_catalog: bool = True` |
| `S/composition.py:456,598,623` | getter, construction, conditional warm-up |
| `S/api/providers/router.py:158-178` | inject the cache and pass `vercel_ai_gateway_catalog=` |
| `S/application/providers/model_listing.py` | `_provider_model_ids`, `list_models`, `list_connection_models`, `_with_metadata`, `_bundled_benchmark` |
| `S/application/providers/benchmark_matching.py:9` | Vercel pass-through and creator aliases |
| `apps/server/tests/conftest.py:233` | `"fetch_vercel_ai_gateway_catalog": False` next to `fetch_live_model_benchmarks` (keeps the harness offline) |
| `SDK/integrations/vercel_ai_gateway/` (new) | `__init__.py`, `reranker.py`, `schemas.py` |
| `.env.example` "Claves nativas" block | commented `AI_GATEWAY_API_KEY` and `VERCEL_AI_GATEWAY_API_BASE` |
| `WEB/src/shared/api/schema.gen.ts` | regenerated (the intermediate `openapi.json` is untracked) |
| `WEB/src/features/providers/model/provider-logos.ts:18,44` | `vercel_ai_gateway: mono("vercel")`, plus any missing creator logos |
| `WEB/src/features/providers/model/provider-popularity.ts:4,70` | rank after `openrouter`, plus any missing creator labels |
| `WEB/public/logos/vercel.svg` (new) | official Vercel mark |

## Data Structures

```python
# S/infrastructure/catalogs/schemas.py
class ProviderType(StrEnum):
    OPENROUTER = "openrouter"
    VERCEL_AI_GATEWAY = "vercel_ai_gateway"
    ...

# S/infrastructure/connections/schemas.py
class CredentialFieldSpec(FrozenModel):
    name: str
    label: str
    kind: CredentialFieldKind
    required: bool
    environment_variable: str | None
    fallback_environment_variables: tuple[str, ...] = ()   # read in order when environment_variable is absent
    placeholder: str | None = None

class VercelAIGatewayModelInfo(FrozenModel):
    model_id: str                                  # "anthropic/claude-sonnet-5"
    model_type: str                                # "language" | "embedding" | "reranking" | other (kept raw)
    context_window_tokens: int | None
    input_cost_per_million_tokens: float | None
    output_cost_per_million_tokens: float | None
    supports_tool_calling: bool | None             # "tool-use" in tags; None when tags absent

# S/application/providers/schemas.py
class VercelAIGatewayCatalog(FrozenModel):
    models: dict[str, VercelAIGatewayModelInfo] = Field(default_factory=dict)
    retrieved_on: date | None = None

# S/config.py (Settings)
fetch_vercel_ai_gateway_catalog: bool = True

# SDK/integrations/vercel_ai_gateway/schemas.py  (Cohere v2 rerank response)
class VercelAIGatewayRerankResult(BaseModel):   # frozen, extra="ignore"
    index: int
    relevance_score: float

class VercelAIGatewayRerankResponse(BaseModel):  # frozen, extra="ignore"
    results: tuple[VercelAIGatewayRerankResult, ...]
```

Vercel wire shapes, from the docs (2026-09/10):

```jsonc
// GET https://ai-gateway.vercel.sh/v1/models   (public; ?include_availability requires Bearer)
{"data": [{"id": "alibaba/qwen-3-14b", "type": "language", "context_window": 40960,
           "tags": ["reasoning", "tool-use"], "pricing": {"input": "0.00000012", "output": "0.00000024"}}, ...]}

// POST https://ai-gateway.vercel.sh/v2/rerank   (Bearer)
{"model": "cohere/rerank-v3.5", "query": "...", "documents": ["...", "..."], "top_n": 2}
→ {"id": "gen_...", "results": [{"index": 1, "relevance_score": 0.999}], "meta": {"billed_units": {"search_units": 1}}}
```

Constants:

```python
VERCEL_AI_GATEWAY_API_BASE = "https://ai-gateway.vercel.sh/v1"
VERCEL_MODEL_TYPE_BY_CAPABILITY = {LLM: "language", EMBEDDING: "embedding", RERANK: "reranking"}
```
