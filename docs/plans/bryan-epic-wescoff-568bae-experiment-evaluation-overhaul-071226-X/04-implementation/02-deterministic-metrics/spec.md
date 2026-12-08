# Deterministic metrics

| | |
|---|---|
| **What changes** | Three new metrics that use no model: ROUGE-L F1, hit rate@k and precision@k. Token recall stops counting citation paths. |
| **Who notices** | The person who reads the scoreboard: the new columns are reproducible and cost nothing. |
| **Files** | 0 new · 6 edited · 0 deleted |
| **Depends on** | [Judge criteria](../01-judge-criteria/spec.md) (the order of the metric registry) |

## Today → Proposed

**Today.** The only metric that compares the answer with the reference is `token_recall`, a set recall over content tokens. It reads the raw answer, so tokens of citation paths can raise it. No retrieval metric uses a cutoff.

**Proposed.** `rouge_l_f1` measures the longest common word sequence of the answer and the reference. `hit_rate_at_k` and `precision_at_k` measure the passages sent to the model. `token_recall` reads `answer_prose`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py` | `EDIT` | `~+3 −0` | Adds `rouge_l_f1`, `hit_rate_at_k` and `precision_at_k` to `ReferenceMetric`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/text_analysis.py` | `EDIT` | `~+8 −0` | Adds `word_tokens`, a lowercase word split that keeps stopwords. |
| `packages/rag-sdk/src/rag_sdk/evaluation/metrics/retrieval.py` | `EDIT` | `+62 −1` | Adds `RougeL`, `HitRateAtK` and `PrecisionAtK`. `TokenRecall` reads `answer_prose`. |
| `apps/server/src/rag_server/application/evaluation/registry.py` | `EDIT` | `~+3 −0` | Registers the three metrics. |
| `apps/server/tests/test_evaluation_registry.py` | `EDIT` | `~+3 −0` | Pins the new order so that `make check` passes. |
| `packages/rag-sdk/tests/test_evaluation_metrics.py` | `EDIT` | `~+30 −0` | Hand-computed values for the three metrics. |

## Steps

### Unit 2 — `feat(evaluation): add rouge-l and retrieval cutoff metrics`

- [x] **1. Add the metric names.** Add `rouge_l_f1`, `hit_rate_at_k` and `precision_at_k` at the end of `ReferenceMetric`.
    - *Done when* pyright accepts the new names in `METRIC_BUILDERS`.
- [x] **2. Add `word_tokens`.** Lowercase the text, split on non-word characters and drop empty strings. Keep the stopwords, because ROUGE-L counts them.
    - *Done when* `word_tokens("The API, v2!")` returns `["the", "api", "v2"]`.
- [x] **3. Write `RougeL`.** Compute the longest common subsequence of the word tokens of `answer_prose` and `expected_answer`. Return the F1 of the LCS precision and the LCS recall.
    - *Done when* identical texts give 1.0, disjoint texts give 0.0, and an empty answer gives 0.0.
- [x] **4. Write `HitRateAtK` and `PrecisionAtK`.** Use the same distinct ranked source paths as `SourceRecall`. The value k is the count of these paths. Write k in the reason.
    - *Done when* two expected paths and four retrieved paths (one hit) give hit rate 1.0 and precision 0.25.
- [x] **5. Register the metrics.** Put them after `normalized_discounted_cumulative_gain` in `METRIC_BUILDERS`.
    - *Done when* `make test` passes.

### Unit 3 — `fix(evaluation): measure token recall on the answer prose`

- [x] **6. Read `answer_prose` in `TokenRecall`.** Replace `evidence.result.answer` with `evidence.answer_prose`.
    - *Done when* an answer that only cites `[recall/terms.md]` gets no credit for the tokens `recall` and `terms`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/evaluation/metrics/retrieval.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/metrics/retrieval.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/metrics/retrieval.py
@@ -92,10 +92,72 @@ class TokenRecall(Metric):
 class TokenRecall(Metric):
     name = "token_recall"
     requires_reference = True
 
     @override
     def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
         expected_tokens = set(content_tokens(_reference_case(evidence).expected_answer))
         if not expected_tokens:
             return MetricReading()
-        answer_tokens = set(content_tokens(evidence.result.answer))
+        answer_tokens = set(content_tokens(evidence.answer_prose))
+
+
+def _longest_common_subsequence(first: Sequence[str], second: Sequence[str]) -> int:
+    previous_row = [0] * (len(second) + 1)
+    for first_token in first:
+        current_row = [0]
+        for position, second_token in enumerate(second, start=1):
+            current_row.append(
+                previous_row[position - 1] + 1
+                if first_token == second_token
+                else max(previous_row[position], current_row[-1])
+            )
+        previous_row = current_row
+    return previous_row[-1]
+
+
+class RougeL(Metric):
+    name = "rouge_l_f1"
+    requires_reference = True
+
+    @override
+    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
+        expected_tokens = word_tokens(_reference_case(evidence).expected_answer)
+        answer_tokens = word_tokens(evidence.answer_prose)
+        if not expected_tokens:
+            return MetricReading()
+        common_length = _longest_common_subsequence(answer_tokens, expected_tokens)
+        if common_length == 0:
+            return MetricReading(value=0.0, reason="no common word sequence with the expected answer")
+        precision = common_length / len(answer_tokens)
+        recall = common_length / len(expected_tokens)
+        value = 2 * precision * recall / (precision + recall)
+        return MetricReading(
+            value=value,
+            reason=f"longest common sequence of {common_length} words: "
+            f"precision {precision:.2f}, recall {recall:.2f}",
+        )
+
+
+class HitRateAtK(Metric):
+    name = "hit_rate_at_k"
+    requires_reference = True
+
+    @override
+    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
+        expected_paths = _reference_case(evidence).expected_source_paths
+        if not expected_paths:
+            return MetricReading()
+        ranked_paths = _ranked_source_paths(evidence.result.chunks)
+        is_hit = any(path in expected_paths for path in ranked_paths)
+        return MetricReading(
+            value=1.0 if is_hit else 0.0,
+            reason=f"{'an' if is_hit else 'no'} expected source among the {len(ranked_paths)} sent",
+        )
+
+# PrecisionAtK: hits / len(ranked_paths); value None when no path was retrieved.
```

> [!DECISION]
> The value k is the number of distinct sources sent to the model, not a fixed cutoff. A fixed cutoff such as @5 would measure passages that some contenders never send.

> [!WARNING]
> Keep the LCS as two rows. A full matrix of a 400-word answer and a 400-word reference holds 160,000 cells per answer.

## Contracts

```python
ReferenceMetric = Literal[
    "correctness_probability",
    "answer_completeness",
    "token_recall",
    "source_recall",
    "mean_reciprocal_rank",
    "normalized_discounted_cumulative_gain",
    "rouge_l_f1",
    "hit_rate_at_k",
    "precision_at_k",
]
```
