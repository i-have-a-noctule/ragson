# SDK ingestion: batch path with synchronous fallback

| | |
|---|---|
| **What changes** | `IngestionPipeline` embeds the changed chunks of an index build through provider batches, and falls back to the normal API. |
| **Who notices** | Nobody directly. Index builds become cheaper and show a new progress step. |
| **Files** | 2 new · 2 edited · 0 deleted |
| **Depends on** | [SDK embedding batch contract](../01-sdk-batch-contract/spec.md) |

## Today → Proposed

**Today.** `_embed_and_upsert` embeds 256 chunks, upserts them, and repeats. Every call is synchronous.

**Proposed.** If the request allows it, a batch client exists, and the changed chunks reach the minimum, the pipeline runs `ProviderBatchEmbedding`. It submits or resumes the batches, waits, upserts the vectors, and embeds the rest synchronously.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/ingestion/checkpoints.py` | `NEW` | `+45` | `EmbeddingBatchCheckpoint`, the `EmbeddingBatchCheckpoints` port and `NO_CHECKPOINTS`. |
| `packages/rag-sdk/src/rag_sdk/ingestion/provider_batch_embedding.py` | `NEW` | `+150` | `ProviderBatchEmbedding`: submit or resume, poll, collect, fall back. |
| `packages/rag-sdk/src/rag_sdk/ingestion/schemas.py` | `EDIT` | `~+10 −0` | New step constant, request flag and config fields. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | `~+45 −5` | Constructor arguments and the branch in `_embed_and_upsert`. |

## Steps

### Unit 4 — `feat(ingestion): embed index builds through provider batches`

- [ ] **1. Add the schema fields.** Add `INGESTION_STEP_EMBEDDING_BATCH = "embedding_batch"`. Add `IngestionRequest.use_provider_batch: bool = False`. Add `IngestionConfig.batch_min_chunks` and `batch_poll_interval_seconds`.
    - *Done when* old callers build both DTOs without changes.
- [ ] **2. Add the checkpoint port.** Define the port in the Contracts section. `NO_CHECKPOINTS` stores nothing.
    - *Done when* the pipeline accepts the port as a keyword-only constructor argument.
- [ ] **3. Compute the chunk digest.** Hash the ordered pairs of chunk id and chunk text with sha256.
    - *Done when* the same bundle and chunking give the same digest twice.
- [ ] **4. Submit or resume.** Load the checkpoint of the collection. If its digest matches, reuse its handles. Else split the chunks by `max_items_per_batch`, submit each part, and save the checkpoint after each submit.
    - *Done when* a second run with a stored checkpoint submits nothing.
- [ ] **5. Wait.** Poll every handle at `batch_poll_interval_seconds`. Report `embedding_batch` progress with the summed `done` and `total`. Wait on `stop_requested`, so a shutdown stops the wait at once.
    - *Done when* a set `stop_requested` raises `IngestionInterruptedError` and keeps the checkpoint.
- [ ] **6. Collect and upsert.** Read the outcome of each completed handle. Check the dimensions against the stored dimensions. Upsert vectors and lexical records in `embed_batch_size` slices with `embedding` progress.
    - *Done when* the upsert order equals the chunk order.
- [ ] **7. Fall back.** Collect the chunks without a vector: failed items, failed, expired or cancelled batches, and parts rejected at submit. Embed them through the current synchronous loop. Log `embedding_batch_fallback` with the reason and the count.
    - *Done when* a rejected submit gives the same index as a synchronous build.
- [ ] **8. Clear the checkpoint.** Clear it after the last upsert, before the manifest write.
    - *Done when* a finished build leaves no checkpoint.

> [!WARNING]
> Let authentication errors propagate. Catch only `EmbeddingBatchRejectedError` and `EmbeddingBatchFailedError` for the fallback.

> [!WARNING]
> Do not submit a batch for a run that has no changed chunks. `_unchanged_report` keeps its current path.

## Changes

> [!NOTE]
> Pseudocode level. Hunks show the signatures and the call sites only.

### `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py
+++ b/packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py
@@ -163,3 +163,8 @@ class IngestionPipeline
     def ingest(
-        self, request: IngestionRequest, *, progress: ProgressListener = ignore_progress
+        self,
+        request: IngestionRequest,
+        *,
+        progress: ProgressListener = ignore_progress,
+        stop_requested: threading.Event | None = None,
     ) -> IngestionReport:
@@ -241,3 +246,4 @@ def _ingest
         embedded = self._embed_and_upsert(
-            collection, chunk_diff.changed_chunks, stored_dimensions, language, progress
+            collection, chunk_diff.changed_chunks, stored_dimensions, language, progress,
+            use_provider_batch=request.use_provider_batch, stop_requested=stop_requested,
         )
@@ -415,8 +421,14 @@ def _embed_and_upsert
     def _embed_and_upsert(
         self,
         collection: str,
         chunks: Sequence[Chunk],
         stored_dimensions: int | None,
         language: TextLanguage,
         progress: ProgressListener,
+        *,
+        use_provider_batch: bool,
+        stop_requested: threading.Event | None,
     ) -> EmbeddedChunks:
+        if self._uses_provider_batch(use_provider_batch, chunks):
+            return self._provider_batch_embedding.embed_and_upsert(...)
```

Control flow of `ProviderBatchEmbedding.embed_and_upsert`:
1. `digest = chunk_digest(chunks)`; `checkpoint = checkpoints.load(collection)`.
2. If `checkpoint` is missing or its digest differs: submit each part, save the checkpoint, and put rejected parts in `pending_fallback`.
3. Loop: poll every open handle, emit `embedding_batch` progress, stop when no handle is open.
4. Read the outcome of completed handles; add the items of failed handles to `pending_fallback`.
5. Upsert the batch vectors in chunk order.
6. Run the synchronous loop on `pending_fallback`; sum the usage of both paths.
7. `checkpoints.clear(collection)`; return `EmbeddedChunks`.

> [!DECISION]
> `stop_requested` is a keyword-only argument like `progress`. A threading event is not request data, and the bootstrap already uses the same pattern.

## Contracts

```text
INGESTION_STEP_EMBEDDING_BATCH = "embedding_batch"   # wire contract with web progress-steps.ts

IngestionRequest.use_provider_batch: bool = False
IngestionConfig.batch_min_chunks: int = Field(default=500, ge=1)
IngestionConfig.batch_poll_interval_seconds: float = Field(default=30, gt=0)

EmbeddingBatchCheckpoint: collection: str, chunk_digest: str,
                          handles: tuple[EmbeddingBatchHandle, ...]

class EmbeddingBatchCheckpoints(ABC):
    def load(self, collection: str) -> EmbeddingBatchCheckpoint | None
    def save(self, checkpoint: EmbeddingBatchCheckpoint) -> None
    def clear(self, collection: str) -> None

IngestionPipeline.__init__(..., embedding_batch_client: EmbeddingBatchClient | None = None,
                           checkpoints: EmbeddingBatchCheckpoints = NO_CHECKPOINTS)
```
