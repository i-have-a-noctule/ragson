# SDK Reranker Implementation

## Overview

This module adds `VercelAIGatewayReranker`, a `Reranker` that scores chunks through the gateway's Cohere-compatible `POST /v2/rerank`. It is a copy of `OpenRouterReranker`'s structure with its own URL, response model and no cost field.

## Files to Modify/Create

- `packages/rag-sdk/pyproject.toml`: new optional extra `vercel_ai_gateway = ["httpx>=0.28.1"]`, added with `uv add --package rag-sdk --optional vercel_ai_gateway "httpx>=0.28.1"`. Then add `vercel_ai_gateway` to the `all` extra, next to `openrouter`, at line 52.
- `packages/rag-sdk/src/rag_sdk/integrations/vercel_ai_gateway/__init__.py` (new): empty, like `integrations/openrouter/__init__.py`.
- `packages/rag-sdk/src/rag_sdk/integrations/vercel_ai_gateway/schemas.py` (new): exports `VercelAIGatewayRerankResult` and `VercelAIGatewayRerankResponse`.
- `packages/rag-sdk/src/rag_sdk/integrations/vercel_ai_gateway/reranker.py` (new): exports `VERCEL_AI_GATEWAY_API_BASE` and `VercelAIGatewayReranker`.

## Implementation Guidelines

Orientative snippets follow. Mirror `integrations/openrouter/reranker.py` line for line, except for the differences shown.

```python
# schemas.py
class VercelAIGatewayRerankResult(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")
    index: int
    relevance_score: float


class VercelAIGatewayRerankResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")
    results: tuple[VercelAIGatewayRerankResult, ...]
```

```python
# reranker.py
VERCEL_AI_GATEWAY_API_BASE = "https://ai-gateway.vercel.sh/v1"
OPENAI_COMPATIBLE_VERSION_PATH = "/v1"
# The gateway serves rerank only in Cohere's dialect, at the host root rather than under /v1.
RERANK_PATH = "/v2/rerank"


def rerank_url(api_base: str) -> str:
    origin = api_base.rstrip("/").removesuffix(OPENAI_COMPATIBLE_VERSION_PATH)
    return f"{origin}{RERANK_PATH}"


class VercelAIGatewayReranker(Reranker):
    name = RerankerName.PROVIDER

    def __init__(self, *, api_key: SecretStr, model: str, timeout_seconds: float,
                 max_attempts: int, api_base: str = VERCEL_AI_GATEWAY_API_BASE,
                 random_seed: int = 0, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        ...
        self._rerank_url = rerank_url(api_base)

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        response = self._post_with_retries({
            "model": self._model,                      # "cohere/rerank-v3.5" — creator-prefixed, never routed
            "query": request.query,
            "documents": [chunk.text for chunk in request.chunks],
            "top_n": len(request.chunks),
        })
        ranking = ...  # VercelAIGatewayRerankResponse.model_validate_json; ValidationError -> RerankResponseParseError(usage=ModelUsage())
        return PassageScoring(
            judgments={request.chunks[result.index].chunk_id: PassageJudgment(score=unit_interval(result.relevance_score))
                       for result in ranking.results if 0 <= result.index < len(request.chunks)},
            usage=ModelUsage(),                        # the rerank response reports no cost
        )
```

- Keep `_is_transient`, `_backoff_seconds`, `_post_with_retries`, `_post`, `_failure_message` and `_redacted` identical in behaviour: 429/5xx retried, 401/403 → `RerankingAuthenticationError`, other non-2xx → `RerankingFailedError`, `httpx.HTTPError` → `RerankingFailedError`, all messages passed through `redact_secrets`.
- Do not import anything from `integrations/openrouter`. Integrations do not depend on each other, and the user chose duplication over a shared module.
- Implement only the `_score` hook and `model_name`, both marked `@override`. The base opens the span and applies the fallback, so do not trace inside the hooks.

## Dependencies

- `httpx>=0.28.1`, `pydantic` and `typing_extensions`.
- From `rag_sdk`: `core.ranking.unit_interval`, `core.redaction.redact_secrets`, `core.schemas.JsonObject`, `core.schemas.ModelUsage`, the `reranking.*` base, errors and schemas, and `tracing.base.TracingRuntime`.

## Integration Notes

- The constructor contract is used by module 03: `VercelAIGatewayReranker(api_key=SecretStr, model=str, timeout_seconds=float, max_attempts=int, api_base=str, random_seed=int, tracing=TracingRuntime | None)`.
- `api_base` receives the connection's `api_base` setting when present (e.g. `https://ai-gateway.vercel.sh/v1`), and otherwise the default. The `/v1` suffix is optional.
- `.importlinter` needs no change: `httpx` is not a forbidden vendor module, and the package imports no vendor SDK.
