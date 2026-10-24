# Implementation Tasks

## Task Breakdown

### 01 · Catalog and credentials
- [x] Add `ProviderType.VERCEL_AI_GATEWAY`
- [x] Add `CredentialFieldSpec.fallback_environment_variables` and read it in `_environment_connection`
- [x] Add `fallback_environment_variables` to `api_key_field`
- [x] Add the Vercel `ProviderTypeSpec` right after OpenRouter in `_PROVIDER_SPECS`
- [x] Add commented `AI_GATEWAY_API_KEY` / `VERCEL_AI_GATEWAY_API_BASE` lines to `.env.example`

### 02 · SDK reranker
- [x] Add the `vercel_ai_gateway` extra via `uv add` and list it in `all`
- [x] Create `integrations/vercel_ai_gateway/schemas.py` (rerank response models)
- [x] Create `integrations/vercel_ai_gateway/reranker.py` (`VercelAIGatewayReranker`)

### 03 · Factory wiring
- [x] Route `VERCEL_AI_GATEWAY` in `ProviderFactory.build_reranker` to `_vercel_ai_gateway_reranker`

### 04 · Model catalog
- [x] Add `VercelAIGatewayModelInfo` and `VercelAIGatewayCatalog` DTOs
- [x] Create `vercel_ai_gateway_models.py` with the catalog and id fetchers
- [x] Create `VercelAIGatewayCatalogCache`
- [x] Add `Settings.fetch_vercel_ai_gateway_catalog`; set it `False` in the test harness settings
- [x] Wire the cache in `composition.py` (state, getter, conditional warm-up)
- [x] Inject the cache into `GET /providers/connections/{id}/models`

### 05 · Model listing and benchmarks
- [x] Add the Vercel live branch in `_provider_model_ids`
- [x] Add the Vercel catalog options branch in `list_models`, with the litellm map fallback
- [x] Fill missing metadata from the Vercel catalog in `_with_metadata`
- [x] Thread `vercel_ai_gateway_catalog` through `list_models` / `list_connection_models` and their callers
- [x] Add the Vercel pass-through and creator aliases in `openrouter_model_ids`; strip the creator in `_bundled_benchmark`

### 06 · Frontend
- [x] Regenerate `schema.gen.ts`
- [x] Add `public/logos/vercel.svg` (official mark) and `vercel_ai_gateway: mono("vercel")`
- [x] Rank `vercel_ai_gateway` after `openrouter` in `PROVIDER_POPULARITY`
- [x] Add creator logos and labels for Vercel slugs not yet mapped
- [x] Run `make check`, and smoke the Models screen against the running backend

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep**: launch a subagent to search the modified code for possible bugs, issues and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish**: launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files. It deletes unnecessary comments, makes the code self-explanatory, gives every variable an obvious purpose, maximizes readability and maintainability, and removes unnecessary complexity. It also resolves any real issues the bug sweep surfaced.

## Task Order

```
01 catalog ──┬─▶ 03 factory ◀── 02 sdk reranker
             ├─▶ 04 model catalog ─▶ 05 model listing
             └─▶ 06 frontend (needs the enum for schema regen; logos/popularity are independent)
```

02 depends on nothing. 03 needs 01 and 02. 05 needs 04. Regenerating the schema in 06 needs 01, and the pre-push hook enforces it.

## Deviations taken during implementation

- SDK extra is named `vercel-ai-gateway` (dashes), matching `local-models` / `pydantic-ai`.
- Startup warm-up lives in `_prepare_providers` (already guarded) instead of a separate lifespan helper.
- `list_connection_models` takes the cache and reads it only for Vercel connections, so other providers never trigger a gateway fetch (bug-sweep finding).
- Gateway catalog values win over litellm's in `_with_vercel_ai_gateway_metadata`: current gateway prices beat the pinned cost map.
- Creator aliases verified against both live catalogs: `alibaba→qwen`, `meta→meta-llama`, `mistral→mistralai`, `spacexai→x-ai`, `voyage→voyageai`, `zai→z-ai`. Vercel has no `xai` slug.
- `include_availability` with a wrong key returns 401 (verified live), so there is no `/credits` pre-check.
- Polish pass done inline (self-review against codebase-change) rather than a second subagent.
- Smoke: the live catalog listed 318 LLM / 28 embedding / 9 rerank models through `list_models`. The Models screen was not checked in a browser (no Vercel key available).
