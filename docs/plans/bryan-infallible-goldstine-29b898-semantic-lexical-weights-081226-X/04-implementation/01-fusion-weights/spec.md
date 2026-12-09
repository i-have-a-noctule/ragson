# Fusion weights

| | |
|---|---|
| **What changes** | Each ranked list of a fusion request can carry a weight, and both fusers multiply its contribution by it. |
| **Who notices** | Nobody (internal). The hybrid retriever uses it in module 02. |
| **Files** | 0 new · 3 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `FusionRequest` holds only `ranked_lists`. Both fusers give every list the same weight.

**Proposed.** `FusionRequest` holds optional `weights`, one per list. `None` keeps the equal weights, so `multi_query` does not change.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/fusion/schemas.py` | `EDIT` | `+14 −1` | `FusionRequest.weights`, a validator, and `list_weights()`. |
| `packages/rag-sdk/src/rag_sdk/fusion/fusers/reciprocal_rank.py` | `EDIT` | `+5 −4` | Each list adds `weight / (k + rank)`. The maximum is the sum of the weights over `k + 1`. |
| `packages/rag-sdk/src/rag_sdk/fusion/fusers/relative_score.py` | `EDIT` | `+9 −7` | A weighted mean of the scaled scores over the non-empty lists. |

## Steps

### Unit 1 — `feat(fusion): weight each ranked list in rank fusion`

- [x] **1. Add the weights to `FusionRequest`.** Add `weights: tuple[float, ...] | None = None`. Add `list_weights()`, which gives `1.0` per list when `weights` is `None`.
    - *Done when* a request with a weight count different from the list count fails validation.
- [x] **2. Weight the reciprocal rank fusion.** Multiply each `1 / (k + rank)` by the weight of its list. Divide by `sum(weights) / (k + 1)`.
    - *Done when* a passage first in every list scores exactly 1 with any weights.
- [x] **3. Weight the relative score fusion.** Multiply each scaled score by the weight of its list. Divide by the sum of the weights of the non-empty lists.
    - *Done when* equal weights give the same scores as today.

> [!WARNING]
> Return a score of 0 when the non-empty lists have a zero weight sum. Never divide by zero.

## Changes

### `packages/rag-sdk/src/rag_sdk/fusion/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/fusion/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/fusion/schemas.py
@@ -1,4 +1,4 @@
 from enum import StrEnum
 
-from pydantic import Field
+from pydantic import Field, model_validator
 
@@ -21,2 +21,15 @@ class FusionRequest(FrozenModel):
 class FusionRequest(FrozenModel):
     ranked_lists: tuple[tuple[RetrievedChunk, ...], ...]
+    weights: tuple[float, ...] | None = None
+
+    @model_validator(mode="after")
+    def weights_match_lists(self) -> "FusionRequest":
+        ...  # 1. weights is None → valid
+        ...  # 2. len(weights) != len(ranked_lists) → ValueError
+        ...  # 3. any weight < 0, or sum(weights) == 0 → ValueError
+        return self
+
+    def list_weights(self) -> tuple[float, ...]:
+        ...  # weights, or (1.0,) * len(ranked_lists)
```

> [!DECISION]
> The weights live on the request, not on `RankFusionConfig`. The config does not know how many lists come or what they mean. The caller does.

### `packages/rag-sdk/src/rag_sdk/fusion/fusers/reciprocal_rank.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/fusion/fusers/reciprocal_rank.py
+++ b/packages/rag-sdk/src/rag_sdk/fusion/fusers/reciprocal_rank.py
@@ -22,9 +22,10 @@ class ReciprocalRankFusion(RankFusion):
     def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
         smoothing_constant = self._config.smoothing_constant
-        maximum_fused_score = len(request.ranked_lists) / (smoothing_constant + FIRST_RANK)
+        list_weights = request.list_weights()
+        maximum_fused_score = sum(list_weights) / (smoothing_constant + FIRST_RANK)
         fused_scores: dict[ChunkIdentity, float] = {}
         chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
-        for ranked_list in request.ranked_lists:
+        for ranked_list, list_weight in zip(request.ranked_lists, list_weights, strict=True):
             for rank, chunk in enumerate(ranked_list, start=FIRST_RANK):
                 identity = chunk_identity(chunk)
-                reciprocal_rank = 1.0 / (smoothing_constant + rank)
+                reciprocal_rank = list_weight / (smoothing_constant + rank)
```

### `packages/rag-sdk/src/rag_sdk/fusion/fusers/relative_score.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/fusion/fusers/relative_score.py
+++ b/packages/rag-sdk/src/rag_sdk/fusion/fusers/relative_score.py
@@ -23,1 +23,1 @@ class RelativeScoreFusion(RankFusion):
-    """Scales each list's scores to [0, 1] by its min and max, then averages them per passage."""
+    """Scales each list's scores to [0, 1] by its min and max, then takes their weighted mean."""
@@ -28,14 +28,16 @@ class RelativeScoreFusion(RankFusion):
     def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
-        non_empty_lists = [ranked_list for ranked_list in request.ranked_lists if ranked_list]
+        weighted_lists = [
+            (ranked_list, weight)
+            for ranked_list, weight in zip(request.ranked_lists, request.list_weights(), strict=True)
+            if ranked_list
+        ]
         summed_scores: dict[ChunkIdentity, float] = {}
         chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
-        for ranked_list in non_empty_lists:
+        for ranked_list, weight in weighted_lists:
             for chunk, scaled_score in zip(ranked_list, _scaled_scores(ranked_list), strict=True):
-                summed_scores[identity] = summed_scores.get(identity, 0.0) + scaled_score
+                summed_scores[identity] = summed_scores.get(identity, 0.0) + weight * scaled_score
-        list_count = len(non_empty_lists)
+        total_weight = sum(weight for _, weight in weighted_lists)
+        ...  # score = summed / total_weight, or 0.0 when total_weight == 0
```

## Contracts

```python
class FusionRequest(FrozenModel):
    ranked_lists: tuple[tuple[RetrievedChunk, ...], ...]
    weights: tuple[float, ...] | None = None  # one per list, each >= 0, sum > 0

    def list_weights(self) -> tuple[float, ...]: ...
```
