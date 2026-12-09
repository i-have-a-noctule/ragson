# Hybrid retrieval

| | |
|---|---|
| **What changes** | The hybrid retriever sends one weight per retriever to the fusion, and the trace shows the weight of each list. |
| **Who notices** | A user who reads the `fuse.*` step of a trace. |
| **Files** | 0 new · 3 edited · 0 deleted |
| **Depends on** | [Fusion weights](../01-fusion-weights/spec.md) |

## Today → Proposed

**Today.** `HybridRetrievalConfig` holds only the candidate count. The trace does not say how much each list counts.

**Proposed.** `HybridRetrievalConfig.retriever_weights` holds one weight per retriever, in retriever order. Each `RankedList` and the `fuse.*` step record that weight.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py` | `EDIT` | `+2 −0` | `HybridRetrievalConfig.retriever_weights` and `RankedList.weight`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/hybrid.py` | `EDIT` | `+12 −5` | A length check, the weights in `FusionRequest`, and the weight on each `RankedList`. |
| `packages/rag-sdk/src/rag_sdk/strategies/run.py` | `EDIT` | `~+8 −0` | `_record_fusion_step` adds a `weights` map when a list has a weight. |

## Steps

### Unit 2 — `feat(retrieval): pass retriever weights to hybrid fusion`

- [x] **4. Add the weights to `HybridRetrievalConfig`.** Add `retriever_weights: tuple[float, ...] | None = None`. Add `weight: float | None = None` to `RankedList`.
    - *Done when* the SDK models import and validate with and without weights.
- [x] **5. Pass the weights from `HybridRetriever` to the fusion.** Check in `__init__` that the weight count equals the retriever count. Send `weights=self._config.retriever_weights` in the `FusionRequest`.
    - *Done when* a hybrid retriever with weights (2, 1) ranks a vector-only passage above a BM25-only passage of the same rank.
- [x] **6. Record the weights in the trace.** `ranked_lists_of` takes optional weights. `_record_fusion_step` writes `weights: {label: weight}` only when a list has one.
    - *Done when* a `hybrid_bm25` trace shows `weights: {"vector": 1.0, "bm25": 1.0}` in `fuse.reciprocal_rank_fusion`.

> [!WARNING]
> Keep `ranked_lists_of` compatible with `TransformedQueryRetriever`. It calls the helper without weights.

## Changes

### `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
@@ -32,3 +32,4 @@ class RankedList(FrozenModel):
 class RankedList(FrozenModel):
     label: str
     top_k: int
     chunks: tuple[RetrievedChunk, ...]
+    weight: float | None = None
@@ -88,2 +89,3 @@ class HybridRetrievalConfig(FrozenModel):
 class HybridRetrievalConfig(FrozenModel):
     candidate_count_per_retriever: int | None = Field(default=None, gt=0)
+    retriever_weights: tuple[float, ...] | None = None
```

### `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/hybrid.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/retrieval/retrievers/hybrid.py
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/retrievers/hybrid.py
@@ -21,7 +21,11 @@ def ranked_lists_of(
 def ranked_lists_of(
-    results: Sequence[RetrievalResult], labels: Sequence[str]
+    results: Sequence[RetrievalResult],
+    labels: Sequence[str],
+    weights: Sequence[float] | None = None,
 ) -> tuple[RankedList, ...]:
-    ...
+    ...  # RankedList(label, top_k, chunks, weight=weights[i] if weights else None)
@@ -45,4 +49,6 @@ class HybridRetriever(Retriever):
         super().__init__(tracing=tracing)
+        ...  # config.retriever_weights is not None and its length != len(retrievers) → ValueError
         self._retrievers = tuple(retrievers)
@@ -57,8 +63,11 @@ class HybridRetriever(Retriever):
             fusion = self._rank_fusion.fuse(
-                FusionRequest(ranked_lists=tuple(result.chunks for result in results))
+                FusionRequest(
+                    ranked_lists=tuple(result.chunks for result in results),
+                    weights=self._config.retriever_weights,
+                )
             )
@@ -65,1 +74,5 @@ class HybridRetriever(Retriever):
-                ranked_lists=ranked_lists_of(results, [result.retriever for result in results]),
+                ranked_lists=ranked_lists_of(
+                    results,
+                    [result.retriever for result in results],
+                    self._config.retriever_weights,
+                ),
```

> [!DECISION]
> The weights follow the retriever order, as the lists do. The hybrid retriever does not know which list is semantic. The server builder names that in module 03.

### `packages/rag-sdk/src/rag_sdk/strategies/run.py`

Logic of `_record_fusion_step`:

1. Collect `{ranked_list.label: ranked_list.weight}` for every list whose weight is not `None`.
2. If the map is not empty, add it to the step payload as `weights`.
3. Keep the step name `fuse.{method}`. It is a trace contract.

## Contracts

```python
class HybridRetrievalConfig(FrozenModel):
    candidate_count_per_retriever: int | None
    retriever_weights: tuple[float, ...] | None  # retriever order

class RankedList(FrozenModel):
    label: str
    top_k: int
    chunks: tuple[RetrievedChunk, ...]
    weight: float | None
```
