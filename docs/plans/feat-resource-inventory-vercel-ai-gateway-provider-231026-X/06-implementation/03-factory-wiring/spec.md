# Factory Wiring Implementation

## Overview

This module routes the rerank capability of a `vercel_ai_gateway` connection to `VercelAIGatewayReranker`. LLM and embedding need no factory change, because they already reach `LiteLLMLanguageModel` and `LiteLLMEmbeddingModel` through `_litellm_arguments`.

## Files to Modify/Create

- `apps/server/src/rag_server/application/providers/factory.py`:
  - Import `VercelAIGatewayReranker` and `VERCEL_AI_GATEWAY_API_BASE` from `rag_sdk.integrations.vercel_ai_gateway.reranker`.
  - `build_reranker` (`:122`): add a branch after the OpenRouter one.
  - Add the method `_vercel_ai_gateway_reranker`, next to `_openrouter_reranker` (`:137`).
- `apps/server/src/rag_server/infrastructure/connections/credentials.py`: if no constant exists yet, add `API_BASE_FIELD = "api_base"` next to `API_KEY_FIELD` (`:29`). Reuse it in `provider_catalog.api_base_field` only if that keeps the change surgical. Otherwise use it in the factory alone.

## Implementation Guidelines

Orientative snippet:

```python
def build_reranker(self, credentials, model, *, tracing) -> Reranker:
    if credentials.connection.provider_type is ProviderType.LOCAL:
        return CrossEncoderReranker(model_name=model, tracing=tracing)
    if credentials.connection.provider_type is ProviderType.OPENROUTER:
        return self._openrouter_reranker(credentials, model, tracing=tracing)
    if credentials.connection.provider_type is ProviderType.VERCEL_AI_GATEWAY:
        return self._vercel_ai_gateway_reranker(credentials, model, tracing=tracing)
    return LiteLLMReranker(...)


def _vercel_ai_gateway_reranker(self, credentials, model, *, tracing) -> Reranker:
    api_key = credentials.secret_values.get(API_KEY_FIELD)
    if api_key is None:
        raise InvalidConnectionConfigurationError("the Vercel AI Gateway connection has no API key")
    api_base = credentials.connection.settings.get(API_BASE_FIELD)
    return VercelAIGatewayReranker(
        api_key=api_key,
        model=model,
        api_base=validate_api_base(api_base) if api_base else VERCEL_AI_GATEWAY_API_BASE,
        timeout_seconds=self._settings.provider_request_timeout_seconds,
        max_attempts=self._settings.provider_max_attempts,
        random_seed=self._settings.execution_random_seed,
        tracing=tracing,
    )
```

- `validate_api_base` is in `infrastructure/connections/credentials.py:41`. It applies the same rule as the litellm path: http(s) only, no userinfo.
- Do not route through `routed_model_name`. The rerank body takes the bare gateway id (`cohere/rerank-v3.5`).
- The `ClientCache` wrapper (`reranker(...)` at `:74-87`) and `_traced_reranker` (`:193`, `via_fallback` → listwise) apply unchanged.

## Dependencies

- Module 01 (`ProviderType.VERCEL_AI_GATEWAY`).
- Module 02 (`VercelAIGatewayReranker` and `VERCEL_AI_GATEWAY_API_BASE`).

## Integration Notes

- `connection_testing._run_probe` (RERANK → `rerank(...)`) works unchanged. A `fallback` status raises `RerankProbeFallbackError`, so a bad rerank model id marks the capability as failing.
- `ProviderConnectionService.validate_selection` already rejects the `decision` role for this connection, because the capability is not declared. A `rerank` role on this connection sets `via_fallback=False` and therefore uses this reranker.
