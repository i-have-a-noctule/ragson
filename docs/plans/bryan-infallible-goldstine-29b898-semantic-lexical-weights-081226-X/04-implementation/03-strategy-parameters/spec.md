# Strategy parameters

| | |
|---|---|
| **What changes** | Three hybrid strategies get two tunable parameters, "Semantic weight" and "Lexical weight", under their Rank fusion stage. |
| **Who notices** | A user who tunes an architecture or a contender of an experiment. |
| **Files** | 0 new · 6 edited · 0 deleted |
| **Depends on** | [Hybrid retrieval](../02-hybrid-retrieval/spec.md) |

## Today → Proposed

**Today.** The Rank fusion stage shows "Fusion method" and "Rank fusion constant (k)". The semantic list and the lexical list count the same.

**Proposed.** The stage also shows "Semantic weight" and "Lexical weight", 0 to 10, default 1. The server sends them to the hybrid retriever in the order (vector, BM25).

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `~+40 −0` | Two fields, a `fusion_weights` property and a both-zero validator on `HybridRetrievalParameters`. |
| `packages/rag-sdk/src/rag_sdk/strategies/pipeline.py` | `EDIT` | `+8 −0` | New `HYBRID_FUSION` stage that adds the two names to `FUSION`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/hybrid_bm25.py` | `EDIT` | `~+2 −2` | Uses `HYBRID_FUSION`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/hybrid_bm25_rerank.py` | `EDIT` | `~+2 −2` | Uses `HYBRID_FUSION`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/evidence_judge.py` | `EDIT` | `~+2 −2` | Uses `HYBRID_FUSION`. |
| `apps/server/src/rag_server/application/strategies/builders/parts.py` | `EDIT` | `+6 −1` | `hybrid_retriever` puts `parameters.fusion_weights` in `HybridRetrievalConfig`. |

## What the user sees

```text
BEFORE                                  AFTER
┌ Rank fusion ─────────────────┐        ┌ Rank fusion ─────────────────┐
│ Fusion method  [Reciprocal ▾]│        │ Fusion method  [Reciprocal ▾]│
│ k              − 60 +        │        │ k              − 60 +        │
└──────────────────────────────┘        │ Semantic weight − 1.00 +     │
                                        │ Lexical weight  − 1.00 +     │
                                        └──────────────────────────────┘
Both lists count the same.              Each slider sets how much its list counts.
```

## Steps

### Unit 3 — `feat(strategies): expose semantic and lexical fusion weights`

- [x] **7. Add the two weight parameters.** Add `semantic_fusion_weight` and `lexical_fusion_weight` to `HybridRetrievalParameters`. Add a `fusion_weights` property and a validator that refuses two zeros.
    - *Done when* `HybridBM25Parameters(semantic_fusion_weight=0, lexical_fusion_weight=0)` fails with a clear message.
- [x] **8. Stage the weights under a hybrid fusion stage.** Add `HYBRID_FUSION` in `pipeline.py`. Use it in `hybrid_bm25`, `hybrid_bm25_rerank` and `evidence_judge`.
    - *Done when* `GET /rag/strategies/parameters` lists both weights in the `fusion` stage of the three strategies, and `multi_query` does not list them.
- [x] **9. Pass the weights from the server builder.** In `StrategyParts.hybrid_retriever`, set `retriever_weights=parameters.fusion_weights` when `parameters` is given.
    - *Done when* `make check` passes, and a run with weights (2, 1) records them in its `fuse.*` step.

> [!WARNING]
> Keep the order of `fusion_weights` equal to the order of `component_retrievers`: vector first, BM25 second.

> [!NOTE]
> The agentic search tool calls `hybrid_retriever()` without parameters. It keeps equal weights, as the user decided.

## Changes

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -278,2 +278,30 @@ class HybridRetrievalParameters(RankedRetrievalParameters):
     )
+    semantic_fusion_weight: float = Field(
+        default=DEFAULT_FUSION_WEIGHT,
+        ge=0,
+        le=MAXIMUM_FUSION_WEIGHT,
+        title="Semantic weight",
+        description=...,  # "How much the vector (meaning) ranking counts in the fusion. 0 ignores it."
+        json_schema_extra=parameter_guidance(recommended_range="0.5-2", sources=(...)),
+    )
+    lexical_fusion_weight: float = Field(
+        ...,  # same bounds, title "Lexical weight"
+        description=...,  # "How much the BM25 (keyword) ranking counts in the fusion. 0 ignores it."
+    )
     lexical_text_weight: float = Field(
@@ -315,5 +343,18 @@ class HybridRetrievalParameters(RankedRetrievalParameters):
     @property
     def rank_fusion_config(self) -> RankFusionConfig:
         ...
+
+    @property
+    def fusion_weights(self) -> tuple[float, float]:
+        return (self.semantic_fusion_weight, self.lexical_fusion_weight)
+
+    @model_validator(mode="after")
+    def one_ranking_counts(self) -> Self:
+        ...  # both weights == 0 → ValueError("Give the semantic or the lexical ranking a weight above 0.")
+        return self
```

> [!DECISION]
> Define `DEFAULT_FUSION_WEIGHT = 1.0` and `MAXIMUM_FUSION_WEIGHT = 10.0` next to the lexical column constants. The new fields have defaults, so saved experiments and browser overrides read 1 and 1 with no migration.

### `packages/rag-sdk/src/rag_sdk/strategies/pipeline.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/pipeline.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/pipeline.py
@@ -36,6 +36,13 @@
 FUSION = PipelineStageSpec(
     id="fusion",
     label="Rank fusion",
     kind="fusion",
     parameter_names=("rank_fusion", "rank_fusion_smoothing_constant"),
 )
+HYBRID_FUSION = with_parameters(
+    FUSION,
+    *FUSION.parameter_names,
+    "semantic_fusion_weight",
+    "lexical_fusion_weight",
+)
```

> [!WARNING]
> Define `HYBRID_FUSION` below `with_parameters`, or define it with `model_copy`. The function sits at the end of the file today.

### `apps/server/src/rag_server/application/strategies/builders/parts.py`

```diff
--- a/apps/server/src/rag_server/application/strategies/builders/parts.py
+++ b/apps/server/src/rag_server/application/strategies/builders/parts.py
@@ -82,5 +82,10 @@ class StrategyParts:
         return HybridRetriever(
             retrievers=component_retrievers,
             rank_fusion=self.rank_fusion(rank_fusion_config),
-            config=HybridRetrievalConfig(candidate_count_per_retriever=candidate_count),
+            config=HybridRetrievalConfig(
+                candidate_count_per_retriever=candidate_count,
+                retriever_weights=parameters.fusion_weights if parameters else None,
+            ),
             tracing=self.tracing,
         )
```

## Contracts

```text
ParameterSpec (served by GET /rag/strategies/parameters)
  semantic_fusion_weight  number  default 1  min 0  max 10  recommended "0.5-2"  stage "fusion"
  lexical_fusion_weight   number  default 1  min 0  max 10  recommended "0.5-2"  stage "fusion"
Strategies: hybrid_bm25, hybrid_bm25_rerank, evidence_judge
```
