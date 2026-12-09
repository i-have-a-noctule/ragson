# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Solo crítico
- **Detail Level**: Pseudocode

## 💬 Q&A and Rationale

### 🏷️ Providers

**Q:** Which providers get the Batch API path first?
**A:** "Check correctly, at least we need to add OpenAI, Azure and OpenRouter with the batch version."
**Decision:** Support OpenAI, Azure OpenAI and OpenRouter. The check gave these facts:
- litellm 1.105.1 (`litellm/batches/main.py`) supports `/v1/embeddings` batches for `openai`, `azure`, `vertex_ai`, `bedrock`, `hosted_vllm`, `litellm_proxy`, `mistral` and `xai`. It has no OpenRouter batch support.
- OpenRouter has its own Batch API at `POST /api/v1/batches`. It accepts `endpoint: "/v1/embeddings"` with inline `requests` (`custom_id`, `body`), one model per batch. Results are paged at `GET /api/v1/batches/{id}/results`, matched on `custom_id`. Batch usage has `cost`. `input_type` and `provider` are not supported for embeddings.
- So OpenAI and Azure use a litellm client, and OpenRouter uses a new httpx client in the existing `integrations/openrouter` package.
**Rejected:** Vertex AI and Bedrock need storage buckets and new connection fields; they stay synchronous for now.

### 🏷️ Restart

**Q:** What happens to a running batch when the server restarts?
**A:** Persist and resume.
**Decision:** Store each pending batch and its index build context in the app database. On boot, restart the interrupted index builds. The pipeline finds the stored batch and polls it, so no paid batch is lost.
**Rejected:** Failing the build makes the user pay twice for one index.

### 🏷️ Failure

**Q:** What does the index build do when the batch fails, expires or the provider rejects it?
**A:** Fall back to the synchronous API.
**Decision:** Embed the chunks that have no vector with the normal API in the same build. Log `embedding_batch_fallback` with the reason. Authentication errors still propagate.
**Rejected:** Failing the build leaves the user with no index for a recoverable provider problem.

### 🏷️ Scope

**Q:** Where does the Batch API apply, and does the user choose it?
**A:** Automatic, index builds only.
**Decision:** Index builds (`POST /knowledge-bases/{id}/indexes`) use the batch path when the provider supports it and the changed chunk count is at least `embedding_batch_min_chunks`. Queries, chunking previews, bootstrap and add documents stay synchronous. The build screen shows a new progress step while the build waits.
**Rejected:** A toggle on the build form adds a choice with one obvious answer; every ingestion on batch makes small incremental ingests wait for hours.

### 🏷️ Agent decisions (no question asked)

- **New family.** The batch contract is the new SDK family `embedding_batches`, not a method on `EmbeddingModel`. A batch is a long job with submit, poll and read phases; a synchronous model has one call.
- **Checkpoint port in ingestion.** The pipeline owns the resume. The port `EmbeddingBatchCheckpoints` lives in `rag_sdk/ingestion/checkpoints.py`. The server implements it on the app database.
- **Capability flag in the catalog.** `ProviderTypeSpec.supports_embedding_batches` marks OpenAI, Azure OpenAI and OpenRouter. A model that the provider rejects falls back at submit time; there is no per-model flag.
- **Cost.** OpenRouter gives `usage.cost`. For OpenAI and Azure, price the prompt tokens with the `input_cost_per_token_batches` entry of the litellm cost map, else `None`.
- **Upsert order.** The batch path embeds every changed chunk first, then upserts in `embed_batch_size` slices. The synchronous path keeps its interleaved loop.
