# Vercel AI Gateway Provider

> "One more gateway in front of the gateway that fronts the labs. Somewhere, a single GPU is being billed by four invoices."
> - El Barto

## Overview

**Request**: Integrate the Vercel AI Gateway as a model provider. From Python it must use the same abstraction as every other provider: a provider connection in the catalog, resolved through `ProviderSelectionResolver` and `ProviderFactory`, wrapped as a `LanguageModel` (plus embeddings and reranking where the gateway supports them), and selectable in the Models screen like any other provider.

**Created**: 2026-10-23

## What

- **A new provider type, `vercel_ai_gateway`.** It offers three capabilities: LLM, embedding and rerank. Decision is left out, because litellm has no Vercel decisions dialect and the gateway's decision support is unverified.
- **Chat and embeddings need no new SDK code.** The pinned litellm `1.105.1` already routes `vercel_ai_gateway/<creator>/<model>` to `https://ai-gateway.vercel.sh/v1`, and its cost map has 99 Vercel entries.
- **Reranking gets a new SDK integration.** `rag_sdk/integrations/vercel_ai_gateway/` adds a reranker that calls the gateway's Cohere-style `POST /v2/rerank`. The gateway does not serve rerank on its OpenAI-compatible endpoint.
- **A live model catalog** built from the gateway's public `GET /v1/models`. It is cached in memory and refreshed off the request path, like the OpenRouter catalog. It feeds the Models screen with ids per capability, context window, price and tool-calling support. A "live" listing calls the same endpoint with the connection's key, which also checks that the key works.
- **Credentials.** There is one API key field and an optional base URL. The env connection `env:vercel_ai_gateway` activates from `AI_GATEWAY_API_KEY` (Vercel's own name), `VERCEL_AI_GATEWAY_API_KEY` (litellm's name) or `VERCEL_OIDC_TOKEN`, checked in that order.
- **Benchmarks.** Gateway ids are `creator/model`, the same shape OpenRouter uses, so they reuse the existing Artificial Analysis and bundled benchmark lookup.
- **Frontend.** The changes are a regenerated wire type, the Vercel mark in `public/logos/`, a logo map entry and a popularity rank. No UI component changes.

## Why

Vercel AI Gateway is a second multi-vendor router with zero token markup, BYOK and per-team budgets. The project exists to compare RAG architectures across models, so offering it next to OpenRouter lets users route the same `creator/model` ids through either gateway and compare cost and latency. Users who already pay for Vercel can also run the app without an OpenRouter account.

## Impact

- **Server**: one enum member and one catalog entry. Credential fields gain env-variable fallbacks, which is a generic, backward-compatible addition. The factory gets a rerank branch. Model listing gets a Vercel branch. Composition gets a new catalog cache, the router gets a new dependency, and settings get a new flag.
- **SDK**: one new integration package with an `httpx`-only extra. LLM, embedding, language-model and agent code paths are unchanged.
- **Frontend**: data-only additions.
- **No migration.** Existing connections, defaults and OpenRouter behaviour are untouched.

## Flow

```
Models screen ──GET /providers/connections/env:vercel_ai_gateway/models?capability=llm
                     │
                     ▼
              list_models ── live=false ─▶ VercelAIGatewayCatalogCache ──(daemon refresh)──▶ GET /v1/models (public)
                     │                         │ empty? ─▶ litellm cost map (vercel_ai_gateway/*)
                     └─ live=true ─▶ GET /v1/models?include_availability  (Bearer key, verifies it)

Run ── ProviderSelectionResolver ─▶ ProviderFactory
          ├─ llm / judge_llm ─▶ LiteLLMLanguageModel   model="vercel_ai_gateway/anthropic/claude-sonnet-5"
          ├─ embedding        ─▶ LiteLLMEmbeddingModel  model="vercel_ai_gateway/openai/text-embedding-3-small"
          └─ rerank           ─▶ VercelAIGatewayReranker POST https://ai-gateway.vercel.sh/v2/rerank
```
