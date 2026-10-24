# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Scope

**Q:** Which capabilities should the Vercel AI Gateway connection offer?
**A:** LLM + Embedding + Rerank.
**Decision:** `capabilities=frozenset({LLM, EMBEDDING, RERANK})`. Chat and embeddings go through the existing LiteLLM adapters. Rerank calls `POST /v2/rerank` directly. `DECISION` is not declared.
**Rejected:** LLM + Embedding only, because the gateway does serve Cohere rerank models. All four including Decision, because litellm has no Vercel decisions config and the dialect is unverified.

**Q:** Should requests carry Vercel provider routing (`providerOptions.gateway.order/only`)?
**A:** Out of scope.
**Decision:** Use the gateway's default routing and send no `providerOptions`.
**Rejected:** An optional connection setting. It adds an extra-body path to three adapters for a feature nobody asked for yet.

### 🏷️ Reranking

**Q:** How should Vercel reranking be implemented?
**A:** A new Vercel reranker.
**Decision:** Add `rag_sdk/integrations/vercel_ai_gateway/reranker.py` (`VercelAIGatewayReranker`) and `schemas.py`, copying the retry, backoff and redaction structure of `integrations/openrouter/reranker.py`. Leave the OpenRouter code untouched.
**Rejected:** A shared HTTP reranker, which the user declined in order to keep OpenRouter untouched. Reusing `OpenRouterReranker` with a different `api_base`, because the class name would be misleading.

**Q:** How should run cost be filled for models litellm does not price?
**A:** litellm cost only.
**Decision:** The SDK cost path stays unchanged, and unknown models report `cost_usd=None`. The rerank response carries no cost, so the reranker always reports `ModelUsage(cost_usd=None)`. Catalog prices appear only in the Models screen.
**Rejected:** Falling back to catalog pricing. It needs a pricing hook from the server into the SDK adapters.

### 🏷️ Model catalog

**Q:** Where should the Models screen get Vercel's model list?
**A:** The live `/v1/models` catalog.
**Decision:** A server fetcher reads the public `GET /v1/models` into an in-memory cache. Non-live listing uses the cache and falls back to the litellm cost map while the cache is empty. Live listing calls `/v1/models?include_availability` with the connection's key.
**Rejected:** The litellm cost map only. It is stale, lists no rerank models, and litellm's "live" listing for Vercel just returns the same static list, so it cannot check the key.

**Q:** How should the catalog cache be built?
**A:** A separate Vercel cache.
**Decision:** Add `application/providers/vercel_ai_gateway_catalog.py` with `VercelAIGatewayCatalogCache`, copying `OpenRouterCatalogCache` (lock, daemon refresh, retry window). `OpenRouterCatalogCache` stays unchanged.
**Rejected:** A generic cache that both providers use. The user preferred not to touch the OpenRouter code.

**Q:** Should the catalog's `tool-use` tag decide whether agent features refuse a model?
**A:** Models screen only.
**Decision:** The tag fills `ProviderModelOption.supports_tool_calling` in listings. `tool_calling_support()` and `ProviderSelectionResolver` keep using litellm's map: unknown models are allowed, and errors surface at run time.
**Rejected:** Enforcing it in the resolver. That would put the catalog into the resolver's dependencies.

**Q:** Should Vercel model options show benchmarks?
**A:** Reuse them through id pass-through.
**Decision:** `openrouter_model_ids` passes Vercel ids through, with a small creator alias map for slugs that differ from OpenRouter's. `_bundled_benchmark` strips the creator prefix for Vercel as it does for OpenRouter. Ids that do not match show no benchmark.
**Rejected:** No benchmarks, which would make Vercel options look poorer than the same models on OpenRouter.

### 🏷️ Credentials

**Q:** Which environment variable seeds `env:vercel_ai_gateway`?
**A:** Both, and Vercel's name wins.
**Decision:** The order is `AI_GATEWAY_API_KEY`, then `VERCEL_AI_GATEWAY_API_KEY`, then `VERCEL_OIDC_TOKEN` (next answer). The key is always passed to litellm explicitly as `api_key`.
**Rejected:** A single name, which breaks either Vercel's docs or litellm's convention.

**Q:** Should the connection accept a Vercel OIDC token?
**A:** Accept an OIDC fallback.
**Decision:** `VERCEL_OIDC_TOKEN` is the last fallback for the `api_key` field and its own activation set. When both are present the API key wins, which matches Vercel's documented precedence. Token expiry surfaces as `ProviderAuthenticationError`.
**Rejected:** API key only.

**Q:** Should the connection form expose a base URL?
**A:** An optional `api_base`.
**Decision:** Use `api_base_field("VERCEL_AI_GATEWAY_API_BASE", required=False, placeholder="https://ai-gateway.vercel.sh/v1")`. The rerank URL is derived from it (`/v1` → `/v2/rerank`).
**Rejected:** A fixed base URL, which would block proxies and test doubles.

### 🏷️ Decisions made by the agent (not asked)

- **Live listing checks the key** by sending `Authorization: Bearer` with `?include_availability`, which Vercel documents as auth-only. The connection probe then fails on a bad key, even for connections without a default model.
- **Catalog warm-up** happens at startup only when a `vercel_ai_gateway` connection exists. Otherwise the cache fills lazily on the first Vercel listing. A new `Settings.fetch_vercel_ai_gateway_catalog: bool = True` turns it off in tests.
- **Popularity rank**: right after `openrouter` in `PROVIDER_POPULARITY`.
- **Logo**: Vercel's official triangle mark as a `mono` asset, `public/logos/vercel.svg`.
- **`OpenRouterCatalogCache` and `OPENROUTER` branches are untouched**, except for the one-line benchmark pass-through condition.
