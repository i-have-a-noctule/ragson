# Metric Reasons Implementation

## Overview

Every `MetricValue` carries a deterministic `reason` string computed from the metric's own evidence; the measure hook returns a `MetricReading` instead of a bare float.

## Files to Modify/Create

- `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py` — add `MetricReading`; add `reason: str | None = None` to `MetricValue` (between `value` and `applicable`); add `metric_reasons: dict[MetricName, str] = {}` to `AnswerEvaluation`
- `packages/rag-sdk/src/rag_sdk/evaluation/base.py` — `Metric._measure` returns `MetricReading`; `measure()` unpacks it
- `packages/rag-sdk/src/rag_sdk/evaluation/metrics/correctness.py`, `context.py`, `grounding.py`, `retrieval.py`, `agentic.py` — all 12 metric hooks return `MetricReading` with template reasons
- `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/answer_evaluator.py` — collect `metric_reasons` from measured values

## Implementation Guidelines

```python
# schemas.py
class MetricReading(FrozenModel):
    value: float | None = None
    reason: str | None = None
```

```python
# base.py — final measure() changes only in the success path
reading = self._measure(evidence)
...
return MetricValue(metric=self.name, value=reading.value, reason=reading.reason, applicable=True)
```

Hook change: `@abstractmethod def _measure(self, evidence: EvaluationEvidence) -> MetricReading: ...`

Reason templates (deterministic, one line each — numbers come from the evidence the metric already read):

| Metric | Reason template |
|---|---|
| `correctness_probability` | `f"decision judge probability correct: {value:.2f}"` |
| `unsupported_figure_count` | `f"{len(evidence.unsupported_figures)} figures or proper names absent from question and context"` |
| `hallucinated_character_fraction` | `f"hallucinated fraction {value:.3f} of answer characters"` (from `evidence.hallucination`) |
| `sentence_support` | `f"mean per-sentence token support {value:.3f}"` (None-value path keeps `reason=None`) |
| `citations_outside_context_count` | `f"{count} cited paths not among retrieved concept paths"` |
| `question_context_similarity` | `f"maximum question-context cosine similarity {value:.3f}"` |
| `over_refusal` | refusal hit: `"answer is a refusal although context similarity is relevant"`; else `"answer is not a refusal or context similarity is low"` |
| `tool_call_count` | `f"{count} tool calls in trace"` |
| `duplicate_search_count` | `f"{count} repeated normalized search queries"` |
| `evidence_path_score` | `f"{matched}/{len(cited)} cited paths read via {READ_CONCEPT_TOOL_NAME}"` |
| `source_recall` | `f"{matched}/{len(expected_source_paths)} expected source paths retrieved"` |
| `mean_reciprocal_rank` | `f"first expected source at rank reciprocal {value:.3f}"` |
| `normalized_discounted_cumulative_gain` | `f"discounted gain over expected source ranks: {value:.3f}"` |
| `token_recall` | `f"{matched}/{len(expected_tokens)} expected answer tokens present in context"` |

None-returning hooks (missing judge/case, cross-language `sentence_support`) return `MetricReading()` — no reason, same semantics as today.

```python
# answer_evaluator.py — inside evaluate(), after measuring
metric_reasons = {
    measured.metric: measured.reason
    for measured in measured_values
    if measured.reason is not None
}
return AnswerEvaluation(..., metric_reasons=metric_reasons)
```

Keep the existing loop shape (non-applicable dropped, errors to `metric_errors`) — reasons ride the same `MetricValue` objects.

## Dependencies

None beyond existing evaluation schemas. `MetricReading` lives next to `MetricValue`.

## Integration Notes

- `AnswerEvaluation` is embedded in `EvaluationJob`/`SingleExecution` payloads and history records — the new dict serializes automatically (`model_dump_json`); old persisted payloads without `metric_reasons` still validate (default `{}`).
- `record_scores` (tracing scores) is unchanged — reasons are payloads, not scores.
- Fakes in `tests/conftest.py` implementing `_measure` (if any beyond the real metrics) must switch to `MetricReading` — pyright strict finds them.
