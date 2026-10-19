# Evaluation Implementation

## Overview

Turn evaluation into three ABC families — `HallucinationDetector`, `CorrectnessJudge`, `Metric` — plus a small `Gate` family, orchestrated by one `AnswerEvaluator` class that replaces the free functions and the `EvaluationDeps` dataclass in `domain/evaluation/service.py`. Expensive shared evidence (detector spans, question–context similarity) is collected once per answer; metrics and gates are uniform calculators over that evidence. Metric and gate failures are result state (`MetricValue.error`), never swallowed into a bare list.

## Files to Modify/Create

- `rag_sdk/evaluation/base.py` — `HallucinationDetector`, `CorrectnessJudge`, `Metric`, `Gate` ABCs (delete Protocols + `EvaluationDeps`).
- `rag_sdk/evaluation/schemas.py` — add `MetricName` (union of `ReferenceFreeMetric | ReferenceMetric`), `HallucinationDetectorName`, `CorrectnessJudgeName`, `HallucinationDetectionRequest`, `HallucinationDetectionResult`, `CorrectnessJudgmentRequest`, `CorrectnessJudgment`, `EvaluationEvidence`, `MetricValue`, `EvaluationRequest`, `EvaluationThresholds`; `AnswerEvaluation` list fields → tuples, add `metric_errors: dict[MetricName, str]`.
- `rag_sdk/evaluation/errors.py` — `EvaluationError` root; `HallucinationDetectorError`, `CorrectnessJudgeError` subclass `EvaluationFailedError(EvaluationError)`; `UnknownEvaluationDatasetError`/`UnknownEvaluationCaseError` move to `rag_server/application/evaluation/errors.py` (they are dataset-repository errors, server-side).
- `rag_sdk/evaluation/metrics/{grounding,context,retrieval,correctness,agentic}.py` (new) — one class per metric.
- `rag_sdk/evaluation/gates.py` (new) — `UnsupportedFiguresGate`, `HallucinationDetectorGate`, `RetrievalAnswerMismatchGate`.
- `rag_sdk/evaluation/answer_evaluator.py` (new) — `AnswerEvaluator`.
- `rag_sdk/evaluation/decision_correctness_judge.py` (was `correctness_judge.py`).
- `rag_sdk/evaluation/agreement.py` (was `cross_strategy.py`).
- Delete `service.py`, `retrieval_metrics.py`, `grounding.py` (functions move into metric modules as private helpers), `retrieval_support.py`, `agentic_metrics.py`.
- `rag_sdk/integrations/lettucedetect/hallucination_detector.py` — hooks.
- `rag_server/application/evaluation/factory.py` (new) — `AnswerEvaluatorFactory` (builds the evaluator per resolved providers, replaces `composition._evaluation_deps_for_keys`).
- Callers: `rag_server/application/jobs/service.py`, `application/jobs/post_execution.py`, `api/rag/dependencies.py`, `api/evaluations/{router,dependencies}.py`, `composition.py:272-299`.
- Tests: `test_evaluation_service.py` (`BrokenDetector`, `RecordingDetector`), conftest `FakeHallucinationDetector`, `FakeCorrectnessJudge` → subclass ABCs.

## Implementation Guidelines

### Detector and judge

```python
class HallucinationDetectionRequest(FrozenModel):
    question: str
    context_texts: tuple[str, ...]
    answer: str


class HallucinationDetectionResult(FrozenModel):
    detector: HallucinationDetectorName
    flagged_spans: tuple[FlaggedSpan, ...]
    hallucinated_character_fraction: Score


class HallucinationDetector(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[HallucinationDetectorName]

    @final
    def detect(self, request: HallucinationDetectionRequest) -> HallucinationDetectionResult:
        has_nothing_to_check = not request.answer.strip() or not request.context_texts
        if has_nothing_to_check:
            return HallucinationDetectionResult(detector=self.name, flagged_spans=(), hallucinated_character_fraction=0.0)
        with self._tracing.span(SpanRequest(name=self.span_name("hallucination_detection"), metadata={"component": self.name, "model": self.model_name})) as observation:
            flagged_spans = self._detect(request)
            fraction = hallucinated_character_fraction(request.answer, flagged_spans)
            observation.update(ObservationUpdate(metadata={"flagged_spans": len(flagged_spans), "hallucinated_character_fraction": fraction}))
            return HallucinationDetectionResult(detector=self.name, flagged_spans=tuple(flagged_spans), hallucinated_character_fraction=fraction)

    @abstractmethod
    def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]: ...
```

- `hallucinated_character_fraction(answer, spans)` moves from `service.py:40` to `rag_sdk/evaluation/text_analysis.py`.
- `HallucinationDetectorName.LETTUCEDETECT = "lettucedetect"`. `LettuceDetectHallucinationDetector(*, model_name, tracing=None)` with `LazyLoadedModel`; `model_name` property (was missing). Its blank-answer guard moves to the base.

```python
class CorrectnessJudgmentRequest(FrozenModel):
    question: str
    expected_answer: str
    answer: str


class CorrectnessJudgment(FrozenModel):
    judge: CorrectnessJudgeName
    probability_correct: Score
    usage: ModelUsage = ModelUsage()


class CorrectnessJudge(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[CorrectnessJudgeName]

    @final
    def judge(self, request: CorrectnessJudgmentRequest) -> CorrectnessJudgment: ...   # span evaluation.correctness_judgment, calls _judge

    @abstractmethod
    def _judge(self, request: CorrectnessJudgmentRequest) -> CorrectnessJudgment: ...
```

`DecisionCorrectnessJudge(*, decision_model: DecisionModel, tracing=None)`, `name = CorrectnessJudgeName.DECISION`: builds `DecisionRequest(context={"question": ..., "expected_answer": ..., "answer": ...}, questions=(CORRECTNESS_QUESTION,))` with `CORRECTNESS_QUESTION = DecisionQuestion(question_id=CORRECTNESS_QUESTION_ID, instructions=..., criteria=...)`; `DecisionError` (non-auth) → `CorrectnessJudgeError`. The "missing answer key" check is now `DecisionModel.decide`'s `DecisionIncompleteError` (module 03), translated to `CorrectnessJudgeError`.

### Evidence, metrics, gates

```python
class EvaluationEvidence(FrozenModel):
    result: RAGResult
    case: EvaluationCase | None = None
    answer_prose: str
    answer_is_refusal: bool
    unsupported_figures: tuple[str, ...]
    hallucination: HallucinationDetectionResult | None = None
    context_similarity: Score | None = None
    collection_errors: tuple[str, ...] = ()


class MetricValue(FrozenModel):
    metric: MetricName
    value: float | None
    error: str | None = None
```

```python
class Metric(Component):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[MetricName]
    requires_reference: ClassVar[bool] = False
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = None

    @final
    def measure(self, evidence: EvaluationEvidence) -> MetricValue:
        is_not_applicable = (
            self.applicable_strategies is not None and evidence.result.strategy not in self.applicable_strategies
        ) or (self.requires_reference and evidence.case is None)
        if is_not_applicable:
            return MetricValue(metric=self.name, value=None)
        try:
            value = self._measure(evidence)
        except EvaluationFailedError as error:
            return MetricValue(metric=self.name, value=None, error=str(error))
        return MetricValue(metric=self.name, value=value)

    @abstractmethod
    def _measure(self, evidence: EvaluationEvidence) -> float | None: ...
```

`measure` is not traced: metrics are pure, cheap calculators, and the correctness metric's judge traces itself. `03-design.md` § Patterns lists pure calculators (`Metric`, `Gate`) next to lifecycle/catalog operations as the untraced exceptions.

`applicable_strategies` / `requires_reference` replace `if result.strategy == AGENTIC_STRATEGY` (`service.py:120`) and the separate `with_reference_metrics` function.

Metric classes (names = current metric literal values; port the existing function bodies as private module-level helpers):

| Module | Class | `name` | Notes |
|---|---|---|---|
| `metrics/grounding.py` | `UnsupportedFigureCount` | `unsupported_figure_count` | `float(len(evidence.unsupported_figures))` |
| | `SentenceSupport` | `sentence_support` | `sentence_support(answer, chunks)` |
| | `CitationsOutsideContextCount` | `citations_outside_context_count` | |
| `metrics/context.py` | `HallucinatedCharacterFraction` | `hallucinated_character_fraction` | `evidence.hallucination.hallucinated_character_fraction` or `None` |
| | `QuestionContextSimilarity` | `question_context_similarity` | `evidence.context_similarity` |
| | `OverRefusal` | `over_refusal` | constructor `(*, minimum_context_similarity: float)` = `settings.evaluation_over_refusal_context_similarity` |
| `metrics/retrieval.py` | `SourceRecall`, `MeanReciprocalRank`, `NormalizedDiscountedCumulativeGain`, `TokenRecall` | reference metrics | `requires_reference = True` |
| `metrics/correctness.py` | `CorrectnessProbability` | `correctness_probability` | `requires_reference = True`, constructor `(*, judge: CorrectnessJudge)`, `CorrectnessJudgeError` → `MetricValue.error` via base |
| `metrics/agentic.py` | `ToolCallCount`, `DuplicateSearchCount`, `EvidencePathScore` | agentic metrics | `applicable_strategies = frozenset({"agentic"})`; `EvidencePathScore` reads `chunk.signals.found_by == "read_concept"`; `SEARCH_STEP_NAME` built from `rag_sdk.strategies.agentic_toolbox.SEARCH_TOOL_NAME` |

```python
class Gate(Component):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[GateName]

    @final
    def check(self, evidence: EvaluationEvidence) -> GateResult:
        return self._check(evidence)

    @abstractmethod
    def _check(self, evidence: EvaluationEvidence) -> GateResult: ...
```

`UnsupportedFiguresGate()`, `HallucinationDetectorGate(*, maximum_fraction)`, `RetrievalAnswerMismatchGate(*, minimum_similarity)` port `_figures_gate`, `_detector_gate`, `_mismatch_gate`. `GateResult.status` stays `GateStatus`.

### `AnswerEvaluator`

```python
class EvaluationThresholds(FrozenModel):
    maximum_hallucinated_fraction: Score
    minimum_context_similarity: Score
    over_refusal_context_similarity: Score


class EvaluationRequest(FrozenModel):
    result: RAGResult
    case: EvaluationCase | None = None


class AnswerEvaluator:
    def __init__(
        self,
        *,
        hallucination_detector: HallucinationDetector,
        embedding_model: EmbeddingModel,
        metrics: Sequence[Metric],
        gates: Sequence[Gate],
        tracing: TracingRuntime | None = None,
    ) -> None: ...

    def evaluate(self, request: EvaluationRequest) -> AnswerEvaluation: ...
    def record_scores(self, evaluation: AnswerEvaluation, *, trace_id: str | None) -> None: ...
```

- `evaluate`: build `EvaluationEvidence` (figures, prose, refusal, detector call catching `HallucinationDetectorError` → `collection_errors`, similarity via `embedding_model.embed` catching `EmbeddingFailedError` → `collection_errors`; authentication errors propagate), run every metric, run every gate, assemble `AnswerEvaluation(passed=all(gate.status != "failed"), gates=..., unsupported_figures=..., flagged_spans=..., reference_free_metrics={...}, reference_metrics={...}, evaluation_errors=collection_errors + metric errors, metric_errors={...})`. Metric values are partitioned into `reference_free_metrics` / `reference_metrics` by `typing.get_args(ReferenceMetric)`.
- `question_context_similarity` keeps its current algorithm (max cosine across chunk vectors, `MAX_EMBEDDED_CHUNK_CHARS = 2000`) as a private method; it returns `None` (not `0.0`) when there are no chunks — the gate then reports `not_evaluated` instead of failing a refusal with no context. Behaviour change, called out in risks.
- `record_scores` = port of `score_reference_free_evaluation` + `score_metrics` using `TraceScore`, then `tracing.flush()`.
- `evaluate_and_score_trace`'s blanket `except Exception` (`service.py:221`) is removed: background evaluation in `rag_server/application/jobs/post_execution.py` catches `RagSdkError` and logs `background_evaluation_failed` with `logger.exception` — this is a background task boundary (no caller to return state to), which is the only place log-and-continue is legitimate.
- Cross-strategy agreement stays a batch aggregate: `rag_server/application/jobs/service.py` keeps calling `agreement.cross_strategy_agreement(answers)` and merges it via `evaluation.model_copy(update={"reference_free_metrics": {..., "cross_strategy_agreement": value}})` (ex `with_cross_strategy_agreement`, now a private function in `jobs/service.py`).

### Server factory

```python
# rag_server/application/evaluation/factory.py
class AnswerEvaluatorFactory:
    def __init__(self, *, settings: Settings, hallucination_detector: HallucinationDetector, tracing: TracingRuntime) -> None: ...

    def evaluator(self, *, embedding_model: EmbeddingModel, correctness_judge: CorrectnessJudge | None) -> AnswerEvaluator:
        reference_free_metrics: list[Metric] = [
            UnsupportedFigureCount(),
            HallucinatedCharacterFraction(),
            SentenceSupport(),
            CitationsOutsideContextCount(),
            QuestionContextSimilarity(),
            OverRefusal(minimum_context_similarity=self._settings.evaluation_over_refusal_context_similarity),
            ToolCallCount(),
            DuplicateSearchCount(),
            EvidencePathScore(),
        ]
        reference_metrics: list[Metric] = [SourceRecall(), MeanReciprocalRank(), NormalizedDiscountedCumulativeGain(), TokenRecall()]
        correctness_metrics: list[Metric] = [CorrectnessProbability(judge=correctness_judge)] if correctness_judge else []
        return AnswerEvaluator(
            hallucination_detector=self._hallucination_detector,
            embedding_model=embedding_model,
            metrics=[*reference_free_metrics, *reference_metrics, *correctness_metrics],
            gates=[
                UnsupportedFiguresGate(),
                HallucinationDetectorGate(maximum_fraction=self._settings.evaluation_maximum_hallucinated_fraction),
                RetrievalAnswerMismatchGate(minimum_similarity=self._settings.evaluation_minimum_context_similarity),
            ],
            tracing=self._tracing,
        )
```

## Dependencies

- Modules 02, 03 (`EmbeddingModel`, `DecisionModel`), 05 (`RetrievedChunk.signals`), 08 (`RAGResult`, `StrategyName`, agentic tool names).

## Integration Notes

- `AnswerEvaluation` wire shape gains `metric_errors` and converts lists to tuples (JSON arrays, unchanged on the wire); module 14 adds `metric_errors` to the frontend schema.
- `aggregation.py` (`summarize`, `build_scorecards`, `build_calibration`, `area_under_roc_curve`, `best_youden_threshold`) stays functional; only its imports change.
