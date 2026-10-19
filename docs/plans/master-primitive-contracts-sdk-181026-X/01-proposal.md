# Primitive Contracts & SDK Split

> "Eighteen Protocols, zero subclasses, and five vector stores that each think 'missing collection' means something different. Interchangeable parts — as long as you never interchange them."
> - El Barto

## Overview

**Request**: Homologate every primitive class family of the codebase (retrievers, rerankers, chunkers, model providers, stores, strategies, evaluators, metrics, repositories, connections, tracing) so that every implementation of a family exposes the same small set of public methods with the same typed request/result schemas, enforced by ABC inheritance (not `Protocol`). Clean and obvious folder structure, ready for an SDK.

**Created**: 2026-10-18

## What

1. Split the repository into a **uv workspace** with two projects:
   - `packages/rag-sdk` → `rag_sdk`: every port (ABC), every DTO, every pure primitive (BM25, RRF, chunkers, strategies, metrics, ingestion pipeline) and every vendor integration behind an optional extra (`rag-sdk[qdrant]`, `rag-sdk[litellm]`, …).
   - `packages/rag-server` → `rag_server`: FastAPI API, application services, connection management, app database, composition root, settings.
2. Replace every `typing.Protocol` port with an **ABC using the template-method pattern**: the base class owns one `@final` public method per operation (uniform guards, tracing span, score contract, error contract, sorting/`top_k` cut) and each implementation only fills a protected `@abstractmethod` hook.
3. Every public method takes **one frozen request DTO and returns one frozen result DTO** (`retrieve(RetrievalRequest) -> RetrievalResult`, `rerank(RerankRequest) -> RerankResult`, `embed(EmbeddingRequest) -> EmbeddingResult`, …). Every result carries `usage: ModelUsage`.
4. Uniform behaviour contracts:
   - Scores are normalized to **[0, 1], higher is better**, validated by the base class.
   - Reranker failures become **result state** (`RerankResult.status == "fallback"`), never a silent log.
   - Vector stores return **empty reads / no-op deletes** on missing collections and wrap every vendor exception into `VectorStoreError`.
   - Tracing lives **in the base template**; the four `Tracing*` wrapper classes disappear.
5. `RetrievedChunk.metadata: dict[str, object]` disappears: concept attributes and pipeline signals become **typed fields** (`Chunk.concept`, `RetrievedChunk.signals`). The frontend is updated to the new shape.
6. The duplicated provider / infrastructure connection stacks collapse into **one generic connections module**.
7. Static enforcement: **pyright** (strict on `rag_sdk`), **import-linter** layer contracts, extra **ruff** rules. Project `CLAUDE.md` documents the new structure.

## Why

- Today only `RAGStrategy` is an ABC; 18 other ports are structural Protocols that no class inherits, so nothing enforces the contract.
- Implementations widen their contracts (`BM25Retriever.retrieve(..., term_frequency_saturation=...)`, `GraphRetriever.retrieve_with_details`, `HybridRetriever.retrieve_ranked_lists`) and consumers depend on the concrete classes (`StrategyDeps.vector_retriever: VectorRetriever`), so nothing is swappable.
- Same signature, different semantics: reranker score scales (0–1, raw logits, provider-defined), raise-vs-fallback, Chroma using L2 while every other store uses cosine, missing-collection behaviour differing per store.
- Domain imports infrastructure in 46 places; ports live in `infrastructure/`; there is no way to extract an SDK without a structural move.

## Impact

- Every Python module moves (`api/`, `application/`, `domain/`, `infrastructure/`, root modules) — no compatibility shims.
- HTTP response shape changes for chunks (`metadata` → `concept` + `signals`) → `rag-frontend` is updated in the same change.
- Existing Chroma collections were created with L2 distance and must be reindexed once (automatic rebuild path).
- The connections SQLite schema is migrated once from the four legacy tables to unified tables.

## Flow

```
                 BEFORE                                         AFTER
 ┌────────────────────────────────────┐        ┌───────────────────────────────────────────┐
 │ domain/  ──imports──► infrastructure│        │ rag_sdk/                                   │
 │   Protocol ports (no inheritance)   │        │   <family>/base.py   ABC + @final methods │
 │   StrategyDeps(VectorRetriever, …)  │        │   <family>/schemas.py Request/Result DTOs │
 │ infrastructure/                      │        │   <family>/<impl>.py  pure implementations│
 │   llm/, stores/  (ports here!)       │        │   integrations/<vendor>/  (extras)        │
 │   providers/ ≈ connections/ (clones) │        │ rag_server/                               │
 │ application/  api/  composition.py   │        │   api/ application/ infrastructure/       │
 └────────────────────────────────────┘        │   composition.py  (wires sdk ABCs)        │
                                                └───────────────────────────────────────────┘

 Template method (every family):

   caller ──► Retriever.retrieve(RetrievalRequest)        @final  (base class)
                 ├─ guard request
                 ├─ open span "retrieval.<name>"
                 ├─ self._retrieve(request) ──────────►   @abstractmethod (subclass)
                 ├─ order + validate scores ∈ [0,1]
                 └─ return RetrievalResult(chunks, candidates, details, usage)
```
