# CER-90: Rerank with a reranker model by default

> "We hired a sommelier to sort the paper cups. Then we were surprised by the bill."
> - El Barto

## Overview

**Request**: Linear CER-90, "Reranker improvement". Use a local reranker model by default. Let the user pick a hosted reranker (Cohere and similar). Offer reranking with a decision model as the second option. Do not rerank with an LLM.

**Created**: 2026-12-08

## What

- The rerank role gets a default: the local cross-encoder `cross-encoder/ms-marco-MiniLM-L-6-v2` on `builtin:local`.
- The server downloads that model on boot when the rerank role uses it and the model is not on disk.
- The LLM listwise reranker and the hidden LLM fallback go away.
- A new `DecisionReranker` scores each passage with the decision model (the decision role).
- Hybrid + rerank gets a `reranker` parameter: `model` (default) or `decision`.
- Hosted rerank calls through LiteLLM and the Vercel AI Gateway record their cost.

## Why

The rerank role has no usable default today. The server then reranks with the chat LLM (`rerank_or_llm_fallback`), and the user does not see it. So Hybrid + rerank costs as much as an extra LLM call per question. A cross-encoder is free on the local machine and costs cents per thousand calls on a hosted provider. A decision model is a small classifier that gives a calibrated relevance probability, without the cost of a chat LLM.

The code for local and hosted rerankers already exists. Only the default, the fallback and the choice are wrong.

## Impact

- Experiments with Hybrid + rerank become cheaper and faster.
- An experiment can compare a reranker model with a decision model on one architecture.
- The first boot downloads 91 MB.
- The Models screen no longer offers LLM connections for the Rerank role.

## Flow

```callstack [Hybrid + rerank builds its reranker]
 HybridBM25RerankStrategyBuilder.build(context)
-├── reranker = components.reranker              # rerank role, else the chat LLM, hidden
+├── parameters.reranker == "model"
+│   └── reranker = components.reranker          # rerank role: local cross-encoder by default
+├── parameters.reranker == "decision"
+│   └── reranker = components.decision_reranker # DecisionReranker on the decision role
 └── HybridBM25RerankRAGStrategy(reranker=...)
```

## Watch out

> [!WARNING]
> Do not start the boot download in the request path. A 91 MB download blocks the first experiment for minutes.

> [!WARNING]
> Keep the `RerankerName.LLM_LISTWISE` member and its prompt name. Stored experiments and traces read them.
