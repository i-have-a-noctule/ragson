# SDK embedding batch contract

| | |
|---|---|
| **What changes** | The SDK gets one contract to submit, poll and read a provider embedding batch. |
| **Who notices** | Nobody (internal). The clients and the pipeline use it. |
| **Files** | 5 new · 1 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The SDK knows only synchronous embedding: `EmbeddingModel.embed` returns vectors in the same call.

**Proposed.** The family `embedding_batches` defines `EmbeddingBatchClient`. A caller submits texts, keeps a serializable handle, polls it and reads vectors by item id.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/embedding_batches/__init__.py` | `NEW` | `+0` | Package marker. |
| `packages/rag-sdk/src/rag_sdk/embedding_batches/schemas.py` | `NEW` | `+70` | `EmbeddingBatchClientName`, the item, handle, status and outcome DTOs. |
| `packages/rag-sdk/src/rag_sdk/embedding_batches/errors.py` | `NEW` | `+30` | `EmbeddingBatchError` hierarchy. |
| `packages/rag-sdk/src/rag_sdk/embedding_batches/base.py` | `NEW` | `+40` | The `EmbeddingBatchClient` ABC with final `submit`, `poll`, `outcome`. |
| `packages/rag-sdk/src/rag_sdk/testing/embedding_batches.py` | `NEW` | `~+60` | `FakeEmbeddingBatchClient` with scripted statuses and failures. |
| `.importlinter` | `EDIT` | `~+1` | Add the family to the layer contract, if the file lists families. |

## Steps

### Unit 1 — `feat(embedding-batches): add the provider embedding batch contract`

- [ ] **1. Add the schemas.** Define the DTOs in the Contracts section as `FrozenModel`s.
    - *Done when* pyright strict passes on the new module.
- [ ] **2. Add the errors.** Root `EmbeddingBatchError` at `RagSdkError`. Add `EmbeddingBatchRejectedError` (submit refused) and `EmbeddingBatchFailedError` (failed, expired, cancelled, or results missing). Add `EmbeddingBatchAuthenticationError` under the provider authentication error base.
    - *Done when* every error carries the provider message, redacted.
- [ ] **3. Add the base.** Public final methods open a span and call one `_`-prefixed hook each.
    - *Done when* a subclass that overrides only the hooks type-checks.
- [ ] **4. Add the fake.** The fake returns a status sequence, then deterministic vectors per item.
    - *Done when* the fake can script "completed", "failed after submit" and "rejected at submit".

> [!WARNING]
> Keep the handle JSON-serializable. The server stores it and resumes it after a restart.

## Changes

### `packages/rag-sdk/src/rag_sdk/embedding_batches/base.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/embedding_batches/base.py
@@ -0,0 +1,40 @@
+class EmbeddingBatchClient(ModelBackedComponent):
+    family: ClassVar[str] = "embedding_batch"
+    name: ClassVar[EmbeddingBatchClientName]
+    max_items_per_batch: ClassVar[int]
+
+    @final
+    def submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...
+    @final
+    def poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...
+    @final
+    def outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome: ...
+
+    @abstractmethod
+    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...
+    @abstractmethod
+    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...
+    @abstractmethod
+    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome: ...
```

Base logic of `outcome`:
1. Call `_outcome`.
2. Check that every vector of the outcome has the same dimensions (reuse the `_uniform_dimensions` rule of `embeddings/base.py`).
3. Record the usage on the span.

> [!DECISION]
> One item is one text. The client packs items into provider requests, so the caller never sees the provider line format.

## Contracts

```text
EmbeddingBatchClientName (StrEnum): LITELLM, OPENROUTER

EmbeddingBatchItem:        item_id: str (min 1), text: str
EmbeddingBatchSubmission:  items: tuple[EmbeddingBatchItem, ...] (1..max_items_per_batch)
EmbeddingBatchHandle:      batch_id: str, client: EmbeddingBatchClientName,
                           model: str, item_ids: tuple[str, ...],
                           provider_data: dict[str, str]   # e.g. input_file_id
EmbeddingBatchState (Literal): "pending", "in_progress", "completed",
                               "failed", "expired", "cancelled"
EmbeddingBatchStatus:      state, done: int >= 0, total: int >= 0, reason: str | None
EmbeddingBatchOutcome:     vectors: dict[str, EmbeddingVector]  # by item_id
                           failed_item_ids: tuple[str, ...]
                           dimensions: int | None
                           usage: ModelUsage
```
