# Providers Layer (LLM · Embedding · Decision · Rerank)

> "Twenty-two vendors, four capabilities, one encryption key in an env var. What could possibly leak?"
> - El Barto

## Overview

**Request**: Build a providers layer for rag-backend, connected to rag-frontend. It covers four services: LLM executions, decision-model executions (Jev and similar), embeddings, and reranking. It must:
- run on LiteLLM, wrapped in our own request/config/response abstraction;
- let providers be activated from env vars or from the UI, with UI secrets stored securely;
- include a `local` provider for embeddings;
- cover the classic vendors plus Azure, Bedrock, Vertex, and OpenAI-/Anthropic-compatible endpoints;
- let each workflow execution pick a provider per role;
- show every configured provider and its status in the UI.

**Created**: 2026-10-16

## What

- **A provider catalog.** It covers 22 provider types. Each declares its capabilities, the credential fields it needs, its env variable names and its LiteLLM routing prefix.
- **Provider connections.** A connection is one configured instance of a provider type. It comes from one of three sources:
  - **environment**: read-only, discovered from vendor env vars such as `OPENAI_API_KEY`;
  - **user**: created in the UI, with its secrets encrypted with MultiFernet in a separate `data/providers.sqlite3`;
  - **builtin**: the always-present `local` provider.
- **Adapters over LiteLLM** that implement our own ports: `LLMProvider`, `EmbeddingProvider`, `Reranker`, and the new `DecisionModel`. LiteLLM is pinned to exactly `1.105.1`. Jev moves to `litellm.systemone`.
- **Per-request role selection.** Workflow requests carry `providers: {llm, judge_llm, embedding, decision, rerank}`, each a `{connection_id, model}` pair. Any role left out falls back to a default stored from the UI, then to the env default.
- **Local models.** Sentence-transformers models for embedding and rerank are downloaded only after the user confirms in the UI. Before confirming, the UI shows each model's size, dimensions, license, languages and remote-code warnings.
- **A `/providers` API slice.** It covers the catalog, connections, connection tests, models, defaults and local models. Write endpoints are protected by `ADMIN_API_TOKEN`.
- **Run provenance and cost.** Every run records which providers it used and what it cost.
- **Frontend.** The empty Providers section becomes a full management screen. The Experiment settings get role pickers.

## Why

Today every model is hard-wired to OpenRouter through one `OPENROUTER_API_KEY`, as `@lru_cache` singletons in `composition.py`. Only the embedding is selectable per request, and only from a fixed 3-value enum. The project exists to compare RAG workflows, so the model behind each role needs to be a swappable strategy, just as strategies, chunkers and retrievers already are.

## Impact

- **New packages:** `domain/providers/`, `infrastructure/providers/`, `application/providers/`, `api/providers/`.
- **Removed:** the OpenRouter-specific adapters, `infrastructure/llm/registry.py`, the `EmbeddingOption` enum and the custom Jev httpx client.
- **Breaking request change:** `embedding` becomes `providers`, or `embedding: ProviderSelection` on knowledge-base and index routes. The frontend changes in lockstep.
- **Dependencies:** adds `litellm==1.105.1` and `cryptography==50.0.2`. Downgrades `openai` from 3.x to `>=2.20,<3`.
- **Unchanged behavior** when only `OPENROUTER_API_KEY` is set: same models and the same collection names.

## Flow

```
                ┌────────────── rag-frontend ───────────────┐
                │ Providers section     Experiment pickers  │
                └──────┬───────────────────────┬────────────┘
                       │ /providers/*          │ POST /rag/batch {providers:{...}}
                ┌──────▼───────────┐   ┌───────▼──────────────────────────┐
                │ api/providers    │   │ api/rag · evaluations · kb       │
                │ (admin token)    │   │ resolve_providers_or_http()      │
                └──────┬───────────┘   └───────┬──────────────────────────┘
                       │                       │
         ┌─────────────▼───────────────────────▼──────────────┐
         │ application/providers                              │
         │  ProviderConnectionService   ProviderSelectionResolver
         │  (env + stored + builtin)    defaults → fallbacks → adapters
         └───────┬───────────────────────────┬────────────────┘
                 │                           │
   ┌─────────────▼──────────┐   ┌────────────▼─────────────────────────┐
   │ SQLite providers.sqlite3│   │ ProviderFactory (cache by revision)  │
   │ MultiFernet secrets     │   │  LiteLLMChat · LiteLLMEmbeddings     │
   └─────────────────────────┘   │  LiteLLMReranker · LiteLLMDecision   │
                                 │  LocalEmbeddings · LocalCrossEncoder │
                                 └────────────┬─────────────────────────┘
                                              ▼
                            LiteLLM 1.105.1 → OpenAI, Anthropic, Bedrock, ...
```
