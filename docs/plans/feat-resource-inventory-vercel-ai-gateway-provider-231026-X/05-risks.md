# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| `?include_availability` might not reject a bad key: the docs show only that an *unauthenticated* call returns 401 | med | Check it once against the live gateway with a deliberately wrong key. If it returns 200, fall back to an authenticated `GET {api_base}/credits` before listing, since that endpoint always needs auth. |
| The `/v1/models` response is ~540 KB and its schema may change (the `type` values, the `pricing` keys) | low | Parse into `extra="ignore"` models with optional fields. A validation error becomes `ModelCatalogUnavailableError`, the cache retries later, and listing falls back to the litellm map. |
| litellm's 99 Vercel cost entries go stale, so new models report `cost_usd=None` | med | Accepted (user decision). The Models screen still shows catalog prices. Revisit if run-cost comparisons across gateways become a goal. |
| The rerank response has no cost field | low | `ModelUsage(cost_usd=None)`. The rerank price is shown only if the catalog provides one. |
| Rerank lives at `/v2/rerank` on the host root, not under `/v1` | med | Derive it from `api_base` with `removesuffix("/v1")`. A custom `api_base` without `/v1` still works. Document the placeholder `https://ai-gateway.vercel.sh/v1`. |
| `relevance_score` is in [0, 1] but non-linear | low | Use `unit_interval()` as OpenRouter does. The base checks `ensure_unit_interval_scores`. |
| The gateway's "reranking" models also include Bedrock, which needs SigV4 BYOK, and API keys are rejected for it | low | It fails as `RerankingFailedError`, and the base falls back to the original order (`status == "fallback"`). |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| `VERCEL_OIDC_TOKEN` in `.env` (e.g. from `vercel env pull`) silently activates `env:vercel_ai_gateway` | med | Accepted (user decision). The connection is only *listed*; it never becomes a default unless `DEFAULT_CONNECTION_ID` / `*_CONNECTION_ID` points to it. |
| OIDC tokens expire (~12 h) while the server keeps the discovered value | med | The expiry surfaces as `ProviderAuthenticationError`, which is never swallowed. Restarting the server re-reads the env. An auto-refresh is out of scope. |
| A new `ProviderType` member breaks the exhaustive `Record<ProviderType, …>` in `provider-logos.ts` | low | Expected: the plan adds the entry in the same change, and `tsc` in `check-api-contract` catches anything missed. |
| `list_models` / `list_connection_models` signature change breaks callers and tests (`test_benchmark_matching.py`, `test_model_listing.py`) | med | Pass the new keyword `vercel_ai_gateway_catalog=` explicitly at every call site. Find them with `git grep -n "list_models(\|list_connection_models("`. |
| Benchmark aliasing gives a wrong score to a differently-named model | low | Only exact id matches count, and the alias map only renames creators. An unmatched model shows no benchmark. |
| `DEFAULT_CONNECTION_ID=env:vercel_ai_gateway` leaves the decision role without a default | low | Existing behaviour: `_environment_default` skips roles whose capability is missing, and the decision role falls back to "none". |

## Edge Cases Identified

- **The cache is empty on first use or after a fetch failure.** Non-live listing returns the litellm map options (chat and embedding only). Rerank shows no suggestions, and the free-text model field still works.
- **Live listing returns no models of a type** (e.g. a team allowlist excludes every rerank model). `EMPTY_LIVE_LISTING_ERROR` → `LiveModelListingError` → 502 with a readable message.
- **The user enters a model id with the routing prefix** (`vercel_ai_gateway/openai/gpt-…`). `routed_model_name` does not double the prefix, and `_bare_model_id` strips it in listings.
- **The rerank index is out of range** in the response. It is skipped, which mirrors OpenRouter (`0 <= index < len(chunks)`).
- **402 (no credits or budget hit)** maps to litellm `APIError` → `LanguageModelRequestError`. In the reranker it maps to `RerankingFailedError`, not retried because it is not transient.
- **429 with `retry-after`** is retried with the existing capped backoff. `retry-after` is not honoured, which is acceptable for a small `provider_max_attempts`.
- **The env var precedence** is `AI_GATEWAY_API_KEY` > `VERCEL_AI_GATEWAY_API_KEY` > `VERCEL_OIDC_TOKEN`. Only the first present value is stored, and its hint is masked.
