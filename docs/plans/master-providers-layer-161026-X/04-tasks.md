# Implementation Tasks

## Task Breakdown

### 01 · Dependencies & settings
- [x] `uv add "litellm==1.105.1" "openai>=2.20,<3" "cryptography==50.0.2"`. Check that `uv.lock` resolves litellm to exactly 1.105.1 and openai to 2.x.
- [x] Add the provider fields to `Settings`: connection ids per role, `decision_model` (with the `JEV_MODEL` alias), `rerank_model`, the database path, the master keys, the admin token, the timeout and the max attempts.
- [x] Remove `default_embedding` and `jev_model`, and update every reader.
- [x] Update `.env.example` with the provider block, using Spanish comments.

### 02 · Domain contracts
- [x] Create `domain/providers/schemas.py`: capabilities, roles, `ROLE_CAPABILITY`, `ProviderSelection(s)`, `RoleProvenance`.
- [x] Create `domain/providers/errors.py` with `MissingProviderRoleError`.
- [x] Add `cost_usd` to `LLMUsage` and `TokenUsage`, using the "unknown stays unknown" summing rule.
- [x] Add `RAGResult.providers_used`.
- [x] Add the `DecisionModel` port plus `DecisionQuestion` and `DecisionResult`.
- [x] Add the `RerankRequestError`, `DecisionRequestError` and `ProviderAuthenticationError` errors.
- [x] Create `DecisionCorrectnessJudge` in `domain/evaluation/correctness_judge.py`. Delete the `Jev*` response schemas.

### 03 · Catalog
- [x] Create `infrastructure/providers/catalog.py` with all 22 `ProviderTypeSpec` entries, including the per-capability routing prefixes and the activation variable sets.
- [x] Create `infrastructure/providers/local_models.py` with the 14 curated local models (11 embedding, 3 rerank).

### 04 · Storage & secrets
- [x] Create `infrastructure/providers/errors.py` and `schemas.py`.
- [x] Create `SecretCipher` (MultiFernet, payload bound to the connection id), `build_secret_cipher` and `mask_secret`.
- [x] Create the `ProviderConnectionStore` Protocol, `schema.sql` and `SQLiteProviderConnectionStore`. File mode 0600, directory mode 0700.
- [x] Add env discovery: merge `.env` with `os.environ`, and create `env:<type>` connections.
- [x] Add the builtin `local` connection.

### 05 · Adapters
- [x] Create `litellm_runtime.py`: env flags, `NO_PROXY`, suppressed debug output, a guard that callbacks are empty, and lazy `get_litellm()`.
- [x] Create `credentials.py`: routing prefixes and per-type kwargs. Validate the Vertex service-account JSON and the `api_base` URL.
- [x] Create the retry helper and secret redaction.
- [x] Create `LiteLLMChat`, moving the message and tool helpers out of `openrouter_chat.py`.
- [x] Create `LiteLLMEmbeddings`, keeping the bare `model_name` and adding a `dimensions` property.
- [x] Create `LiteLLMReranker` and `LiteLLMDecisionModel` (`systemone`).
- [x] Move `LocalEmbeddings` (`local_files_only`, prefixes, remote code). Create `LocalCrossEncoderReranker`.
- [x] Tracing: add cost to `UsagePayload`, pass it to Langfuse `cost_details`, and add `TracingReranker` and `TracingDecisionModel`.
- [x] Delete the OpenRouter adapters, `openrouter_connection.py` and the Jev httpx client.

### 06 · Factory & resolution
- [x] Create the `application/providers/schemas.py` request and response models.
- [x] Create `ProviderConnectionService`: merge, CRUD with validation, status rules, role defaults, secret rotation.
- [x] Create `ProviderFactory`: an LRU cache keyed by revision, dispatch to adapters, tracing wrappers, `evict_connection`.
- [x] Create `ProviderSelectionResolver`: explicit selection, then UI default, then env default, then fallback, then a 422 error. Add `resolve_embedding`.
- [x] Add model listing: the LiteLLM cost map, live discovery and local models.
- [x] Add connection testing: a probe per capability, the aggregate state, and redacted errors.

### 07 · Local models
- [x] Create `LocalModelManager`: list, inspect (HF metadata), download (`snapshot_download` with progress), delete, markers, `adopt_existing_cache`.
- [x] Create `LocalModelDownloadRegistry` on `app.state`, plus a composition accessor.

### 08 · Providers API
- [x] Add the admin token guard (`hmac.compare_digest`, 503 when unset).
- [x] Add the `/providers` routes for types, connections CRUD, test and models, defaults, and local models.
- [x] Add `provider_errors_to_http` mapping. Make sure secrets never appear in 422 bodies.
- [x] Register the router in `main.py`.

### 09 · Workflow integration
- [x] Replace `embedding` with `providers` in `RAGQuery`, `BatchRequest` and `EvaluationRequest`. Use `ProviderSelection` in the ingest, index and preview requests.
- [x] Add `providers_used` to `BatchJob` and `EvaluationJob`.
- [x] Rewire `composition.py`: provider singletons, retrievers keyed by `ResolvedRoleKey`, cached strategy and evaluation deps keyed by `ResolvedProvidersKey`, the correctness judge from the decision role, the ingestion pipeline.
- [x] `lifespan`: LiteLLM runtime first, download registry, cache adoption, secret rotation, and a bootstrap that tolerates a missing embedding provider.
- [x] Add `resolve_providers_or_http` and `resolve_embedding_or_http`, and extend `UPSTREAM_PROVIDER_ERRORS`.
- [x] Update the rag, evaluations and knowledge-base dependencies and query params.
- [x] `StrategyDeps`: rename `llm_reranker` to `reranker` and add `providers_used`. Pass provenance into `finalize`.
- [x] Add `embedding_provider_type` and `embedding_dimensions` to the collection metadata. Add the dimension guard in ingestion and in `VectorRetriever`.
- [x] Tracing attributes: per-role provider type and model tags.
- [x] Delete `infrastructure/llm/registry.py` and `EmbeddingOption`. The grep check must return no matches outside `tests/`.

### 10 · Frontend (rag-frontend)
- [x] Load the `frontend-design` skill and read `DESIGN.md`.
- [x] Add the provider types in `src/lib/providers/schemas.ts`, and extend `src/lib/schemas.ts`.
- [x] Add the provider functions to `src/lib/api.ts`, and add embedding params to the index and preview calls.
- [x] Make the Astro proxy inject `RAG_ADMIN_API_TOKEN` server-side, and update `.env.example`.
- [x] Add the `useProviders`, `useLocalModels` and `useConnectionModels` hooks.
- [x] Build the Providers section: banners, role defaults, connection cards, the create/edit dialog, test, delete.
- [x] Build the local models panel: the info card, the confirm dialog with the remote-code warning, download progress, the custom HF id flow, delete.
- [x] Add `ProviderRolePickers` to the Experiment settings, persisted in localStorage, and send `providers` in `readBatchRequest`.
- [x] Add an embedding picker to the index build UI.
- [x] Show provenance and cost in Pipelines and History.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the change once it is applied:
  - [x] **Bug sweep:** launch a subagent to search the modified code for possible bugs, issues and inconsistencies: logic errors, edge cases, broken contracts, dead code, regressions. Report concrete findings as `file:line` references.
  - [x] **Polish:** launch a subagent that invokes the `codebase-change` skill and applies the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. It also resolves any real issues the bug sweep found.

## Task Order

```
01 deps/settings ─▶ 02 domain ─▶ 03 catalog ─▶ 04 storage ─┐
                                                           ├─▶ 06 factory/resolution ─▶ 08 API ─┐
                                    05 adapters ◀──────────┘          ▲                         ├─▶ 10 frontend
                                        └──────────▶ 07 local models ─┘   09 workflow ◀─────────┘
                                                                         (needs 06 + 07)
```
Modules 05 and 07 can run in parallel once 04 is done. Module 09 and module 08 can run in parallel after 06. Module 10 needs both 08 and 09.
