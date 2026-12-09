# Semantic and lexical weights in hybrid fusion (CER-99)

> "Fifty-fifty since day one. Nobody asked the embeddings if they wanted to share the podium with a word counter."
> - El Barto

## Overview

**Request**: Work on Linear issue CER-99, "Assign a weight to the semantic and the lexical". The user does not know the current weight distribution in the final chunk ranking. The user wants to change it in the RAG architecture.

**Created**: 08/12/2026

## What

Today the hybrid fusion gives the same weight to the semantic (vector) list and the lexical (BM25) list. Nothing in the code changes this balance.

The change adds two independent strategy parameters, `semantic_fusion_weight` and `lexical_fusion_weight`. Each one is a number from 0 to 10, default 1. Both fusion methods honor them:

| Method | Today | Proposed |
|---|---|---|
| Reciprocal rank | Each list adds `1 / (k + rank)` | Each list adds `weight / (k + rank)` |
| Relative score | Plain mean of the scaled scores | Weighted mean of the scaled scores |

The weights show as two sliders under the Rank fusion stage of `hybrid_bm25`, `hybrid_bm25_rerank` and `evidence_judge`. The architecture detail screen and each experiment contender show them.

## Why

The core of the product is a single-variable sweep. The semantic/lexical balance is the most common knob of a hybrid pipeline, and today the user cannot turn it. With the weights, one experiment can compare 1/1, 2/1 and 1/2 on the same testset.

## Impact

- `rag_sdk.fusion`: `FusionRequest` gets optional per-list weights. Both fusers read them.
- `rag_sdk.retrieval`: `HybridRetrievalConfig` carries the weights. The trace records the weight of each list.
- `rag_sdk.strategies`: two new parameters on `HybridRetrievalParameters`, and a hybrid fusion stage that lists them.
- `rag_server`: `StrategyParts.hybrid_retriever` passes the weights.
- `web-frontend-ui`: regenerated wire types only. The catalog draws the sliders.
- Saved experiments: they read the defaults (1 and 1), so their rankings do not change.

## Flow

```mermaid
flowchart LR
  P[HybridRetrievalParameters<br/>semantic 1.5 · lexical 1] --> B[StrategyParts.hybrid_retriever]
  B --> C[HybridRetrievalConfig<br/>retriever_weights = 1.5, 1]
  C --> H[HybridRetriever]
  V[vector list] --> H
  L[BM25 list] --> H
  H --> F[FusionRequest<br/>ranked_lists + weights]
  F --> R[Weighted RRF or<br/>weighted relative score]
  R --> S[one ranking in 0..1]
```

## Watch out

> [!WARNING]
> Keep the score in `[0, 1]`. Divide the weighted sum by the weighted maximum, so a passage first in every list still scores exactly 1.

> [!WARNING]
> Reject a zero sum of weights. If both weights are 0, the fusion has no ranking, so the parameter model refuses it before a run.

> [!WARNING]
> Do not put the new parameters on the shared `FUSION` stage. `multi_query` uses that stage and has no lexical list.
