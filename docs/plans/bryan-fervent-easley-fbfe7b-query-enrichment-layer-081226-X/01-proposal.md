# Query enrichment layer (CER-96)

> "Your users ask bad questions. Now you can pay a model to ask better ones, five times per question, and measure exactly how much that did not help."
> - El Barto

## Overview

**Request**: Add an optional query enrichment layer before retrieval. It must be modular, it must work with every RAG architecture, and each experiment contender must be able to turn techniques on. One drawer explains every technique with an animated diagram. Linear issue CER-96: query routing, query decomposition, query expansion, query rewriting.

**Created**: 2026-12-08

**Suggested branch**: `1878bj/cer-96-query-improvement-tecniques`

## What

- A new SDK family, `rag_sdk.query_enrichment`, with one enricher per technique:
  - **Routing**: the decision model picks the root folders of the knowledge base that the question needs. The search then runs only on chunks in those folders.
  - **Rewriting**: the enrichment model rewrites the question into a clear search query.
  - **Decomposition**: the enrichment model splits a multi-part question into sub-questions. Each one is searched, then the lists are fused.
  - **Expansion**: the enrichment model writes related terms. They join the search query.
  - **Hypothetical answer** (HyDE, moved from the old `query_transformation` family): the model writes a short answer, and the search uses it.
- A chain runs the enabled techniques in one fixed order: route, rewrite, decompose, expand, hypothetical answer.
- An `EnrichedRetriever` wraps the retriever of every architecture. Only search sees the enriched queries. Rerank, the answer and the judge keep the original question.
- The agentic architecture supports rewriting only. The agent gets the rewritten question.
- A new provider role, `enrichment_llm`, falls back to the `llm` role. Each contender can pick its own enrichment model.
- A new filter field, `root_folders`, on `ConceptFilter` and in every store.
- The `multi_query` architecture and the `query_transformation` family are removed.
- New experiment, step 2: each contender row gets a first **Query** column with one toggle per technique, its settings and its model.
- One level 3 drawer, **Query enrichment**, plays an animated diagram for each technique.
- The Compare drawer of the Questions tab shows the search queries and the folders of each contender.

## Why

Experiments compare RAG pipelines. Today the question goes to retrieval unchanged in every architecture except `multi_query`. A user cannot measure the effect of a query technique on the same architecture. With this layer, a single-variable sweep such as "hybrid rerank, routing off" against "hybrid rerank, routing on" is one click.

## Impact

- `rag_sdk`: one new family, one new retriever, one new filter field. Two families and one strategy are deleted.
- `rag_server`: one new provider role, one new contender field, one new catalog endpoint.
- Vector and lexical records get a `root_folder` field. The record format goes to version 3, so the next ingest of each index re-upserts its chunks.
- `web-frontend-ui`: one new pipeline column, one new drawer, five new animated scenes, one new latency stage.

## Flow

```mermaid
flowchart LR
  Q[Question] --> S[Strategy.execute]
  S --> R[EnrichedRetriever]
  subgraph Chain[QueryEnrichmentChain, fixed order]
    direction LR
    RT[Route<br/>decision model] --> RW[Rewrite] --> DC[Decompose] --> EX[Expand] --> HY[Hypothetical answer]
  end
  R --> Chain
  Chain -->|search queries + root folders| B[Base retriever<br/>vector / hybrid / graph]
  B -->|one list per query| F[Rank fusion]
  F --> RR[Rerank / select]
  Q -. original question .-> RR
  RR --> A[Answer]
  Q -. original question .-> J[Judge]
```

## Watch out

> [!WARNING]
> Expect one re-embedding of every default index on the first boot. The record format moves to version 3 for the `root_folder` field, so bootstrap re-upserts every chunk.

> [!WARNING]
> Expect saved experiments with a `multi_query` contender to become unreadable (HTTP 410). The project is not released, and the user chose to remove `multi_query` with no legacy reader.

> [!WARNING]
> Keep the original question in `RAGResult.query`. The judge, the grounding check and the question-context similarity read it. An enriched text there changes every score.
