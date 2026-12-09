# Provider Batch API for index embedding (CER-102)

> "Half the price, up to 24 hours of waiting. Finally, an index build that matches the speed of a committee decision."
> - El Barto

## Overview

**Request**: Use the Batch API of the provider to embed chunks when a knowledge base index is built. Use the normal embedding API only when the provider or the model has no Batch API. The index build must handle both cases correctly and fit the modular architecture.

**Created**: 2026-12-08

## What

- A new SDK family, `embedding_batches`, defines one contract to submit, poll and read a provider embedding batch.
- Three clients implement it: OpenAI and Azure OpenAI (through litellm files and batches), and OpenRouter (its own `/api/v1/batches` API, over httpx).
- The ingestion pipeline gets a batch path. It submits every changed chunk in provider batches, waits, then upserts. Chunks that the batch did not embed go through the normal API.
- The server marks the batch-capable provider types in the provider catalog. Index builds use the batch path automatically above a minimum chunk count.
- The server persists each pending batch in the app database. On boot, it resumes the interrupted index builds and reuses the paid batch.
- The index build screen shows a new step: "Waiting for the provider batch".

## Why

Today no code uses a provider Batch API. Every index build sends synchronous requests of 64 texts. A Batch API costs about 50% less per token and has separate, higher rate limits. Large knowledge bases are the main cost of an index build, so the batch path must be the first choice.

## Impact

- `rag_sdk`: one new family, two new integration clients, one new path in `IngestionPipeline`.
- `rag_server`: a catalog flag, one adapter method, settings, one app database store (SQL and Mongo), index build resume on boot.
- `web-frontend-ui`: one progress step label. No new screen.
- Synchronous embedding (queries, previews, bootstrap, add documents) does not change.

## Flow

```mermaid
flowchart TD
  A[POST /knowledge-bases/id/indexes] --> B[start_index_build]
  B --> C[IngestionPipeline.ingest use_provider_batch=True]
  C --> D{batch client present and chunks >= minimum?}
  D -- no --> S[Synchronous embed and upsert, as today]
  D -- yes --> E{checkpoint for this collection and chunk digest?}
  E -- yes --> P[Poll the stored batches]
  E -- no --> F[Submit batches, save checkpoint]
  F --> P
  P --> G{batch completed?}
  G -- yes --> H[Read vectors, upsert]
  G -- failed, expired, rejected --> I[Embed the missing chunks synchronously]
  H --> I
  I --> J[Clear checkpoint, sync graph, write manifest]
```

## Watch out

> [!WARNING]
> Never swallow an authentication error in the fallback. `ProviderAuthenticationError` subclasses always propagate (AGENTS.md behaviour contract).

> [!WARNING]
> Keep the chunk order deterministic. The resume on boot finds the stored batch through a digest of the chunk ids and texts. A different digest submits a new batch and pays again.

> [!WARNING]
> Expect provider-side rejections. An Azure deployment that is not a "Global Batch" deployment, and an OpenRouter model without the batch variant, reject the batch. The fallback to the normal API handles both.
