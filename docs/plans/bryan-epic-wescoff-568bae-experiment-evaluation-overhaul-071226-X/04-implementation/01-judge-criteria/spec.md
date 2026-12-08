# Judge criteria

| | |
|---|---|
| **What changes** | The JEV judge answers four decision questions in one call and sees the retrieved passages. |
| **Who notices** | The person who reads an experiment: four judge metrics replace one. |
| **Files** | 3 new · 11 edited · 2 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `DecisionCorrectnessJudge` asks JEV one question: does the answer match the expected answer? It reads the raw answer with its citation paths, and never the context.

**Proposed.** `DecisionAnswerJudge` asks four questions in one `DecisionRequest`: correctness, completeness, faithfulness and relevance. It reads the answer without citations and the numbered passages. `AnswerEvaluator` calls it once and four metrics read its judgment.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py` | `EDIT` | `+38 −10` | Adds `JudgeCriterion`, `AnswerJudgmentRequest`, `AnswerJudgment`, three metric names and the judgment field on the evidence. |
| `packages/rag-sdk/src/rag_sdk/evaluation/base.py` | `EDIT` | `~+12 −12` | Renames `CorrectnessJudge` to `AnswerJudge`, with a `prompt_version` property. |
| `packages/rag-sdk/src/rag_sdk/evaluation/errors.py` | `EDIT` | `~+2 −2` | Renames `CorrectnessJudgeError` to `AnswerJudgeError`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/decision_correctness_judge.py` | `DELETE` | `~−66` | Replaced by the answer judge. |
| `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/decision_answer_judge.py` | `NEW` | `+118` | The four decision questions, the context rendering and the prompt version. |
| `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/answer_evaluator.py` | `EDIT` | `+34 −2` | Calls the judge once per answer and stores `judge_usage`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/metrics/correctness.py` | `DELETE` | `~−36` | Replaced by the judged metrics. |
| `packages/rag-sdk/src/rag_sdk/evaluation/metrics/judged.py` | `NEW` | `+52` | One metric per criterion. Each metric reads `evidence.judgment`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/decision_model.py` | `EDIT` | `~+6 −2` | Wraps an invalid probability in `DecisionIncompleteError`. |
| `packages/rag-sdk/src/rag_sdk/testing/evaluation.py` | `EDIT` | `~+20 −12` | `FakeCorrectnessJudge` becomes `FakeAnswerJudge`. |
| `apps/server/src/rag_server/application/evaluation/registry.py` | `EDIT` | `~+10 −8` | Registers the four judged metrics. Removes the judge from the build context. |
| `apps/server/src/rag_server/application/evaluation/factory.py` | `EDIT` | `~+4 −4` | Passes the judge to `AnswerEvaluator`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+6 −6` | `get_answer_judge` replaces `get_correctness_judge`. |
| `apps/server/tests/test_evaluation_registry.py` | `EDIT` | `~+4 −1` | Pins the new metric order so that `make check` passes. |
| `apps/server/tests/test_evaluation_service.py` | `EDIT` | `~+12 −8` | Uses the new names of the judge. |
| `packages/rag-sdk/tests/test_evaluation_metrics.py` | `EDIT` | `~+6 −6` | Uses `FakeAnswerJudge`. |

## Steps

### Unit 1 — `feat(evaluation): judge answers on four criteria in one decision call`

- [x] **1. Add the judgment contracts.** Add `JudgeCriterion`, `AnswerJudgmentRequest` and `AnswerJudgment` to `schemas.py`. Add `answer_completeness` to `ReferenceMetric`, and `context_faithfulness` and `question_relevance` to `ReferenceFreeMetric`.
    - *Done when* `uv run pyright packages/rag-sdk` reports no error in `schemas.py`.
- [x] **2. Rename the judge base.** Rename `CorrectnessJudge` to `AnswerJudge` and `CorrectnessJudgeError` to `AnswerJudgeError`. The final `judge()` takes `AnswerJudgmentRequest`. Add the abstract property `prompt_version`.
    - *Done when* no file imports `CorrectnessJudge` (`grep -rn CorrectnessJudge packages apps/server` is empty).
- [x] **3. Write `DecisionAnswerJudge`.** Build one `DecisionQuestion` per criterion. Send the reference questions only when `expected_answer` is set. Render the passages as numbered blocks.
    - *Done when* a scripted `DecisionModel` receives four questions with a case and two without one.
- [x] **4. Wrap invalid decisions.** In the LiteLLM decision model, catch the pydantic `ValidationError` of `DecisionResult` and raise `DecisionIncompleteError`.
    - *Done when* a probability of 1.4 gives a metric error and no crash of the case.

> [!WARNING]
> Do not catch `DecisionAuthenticationError`. Authentication errors always propagate (`AGENTS.md`, behavior contracts).

- [x] **5. Call the judge once in `AnswerEvaluator`.** Add `judge: AnswerJudge | None` to the constructor. Build the judgment while the evidence is built. Store `judge_usage` on `AnswerEvaluation`.
    - *Done when* one evaluation makes exactly one `decide` call.
- [x] **6. Add the judged metrics.** Create `metrics/judged.py` with `JudgedCorrectness`, `JudgedCompleteness`, `JudgedFaithfulness` and `JudgedRelevance`. Delete `metrics/correctness.py`.
    - *Done when* each metric gives `value=None` with no judge, and gives `error` after a failed judgment.
- [x] **7. Wire the server.** Register the four metrics in `METRIC_BUILDERS` after `evidence_path_score`. Remove `correctness_judge` from `EvaluationBuildContext`. Pass the judge to the factory.
    - *Done when* `make test` and `make lint` pass.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
@@ -12,24 +12,30 @@ ReferenceFreeMetric = Literal[
 ReferenceFreeMetric = Literal[
     "unsupported_figure_count",
     "hallucinated_character_fraction",
     "sentence_support",
     "citations_outside_context_count",
     "question_context_similarity",
     "over_refusal",
     "cross_strategy_agreement",
     "tool_call_count",
     "duplicate_search_count",
     "evidence_path_score",
+    "context_faithfulness",
+    "question_relevance",
 ]
 ReferenceMetric = Literal[
     "correctness_probability",
+    "answer_completeness",
     "token_recall",
     "source_recall",
     "mean_reciprocal_rank",
     "normalized_discounted_cumulative_gain",
 ]
@@ -42,4 +48,4 @@ class HallucinationDetectorName(StrEnum):
-class CorrectnessJudgeName(StrEnum):
+class AnswerJudgeName(StrEnum):
     DECISION = "decision"
+
+
+JudgeCriterion = Literal[
+    "correctness_probability", "answer_completeness", "context_faithfulness", "question_relevance"
+]
@@ -78,12 +84,24 @@ class HallucinationDetectionResult(FrozenModel):
-class CorrectnessJudgmentRequest(FrozenModel):
+class AnswerJudgmentRequest(FrozenModel):
     question: str
-    expected_answer: str
     answer: str
+    context_texts: tuple[str, ...]
+    expected_answer: str | None = None
 
 
-class CorrectnessJudgment(FrozenModel):
-    judge: CorrectnessJudgeName
-    probability_correct: Score
+class AnswerJudgment(FrozenModel):
+    judge: AnswerJudgeName
+    prompt_version: str
+    probabilities: dict[JudgeCriterion, Score]
     usage: ModelUsage = ModelUsage()
@@ -90,8 +108,10 @@ class EvaluationEvidence(FrozenModel):
 class EvaluationEvidence(FrozenModel):
     result: RAGResult
     case: EvaluationCase | None = None
     answer_prose: str
     answer_is_refusal: bool
     unsupported_figures: tuple[str, ...]
     hallucination: HallucinationDetectionResult | None = None
     context_similarity: float | None = None
+    judgment: AnswerJudgment | None = None
+    judgment_error: str | None = None
@@ -124,6 +144,7 @@ class AnswerEvaluation(FrozenModel):
     evaluation_errors: tuple[str, ...] = ()
     metric_errors: dict[MetricName, str] = Field(default_factory=dict[MetricName, str])
     metric_reasons: dict[MetricName, str] = Field(default_factory=dict[MetricName, str])
+    judge_usage: ModelUsage | None = None
```

> [!DECISION]
> `correctness_probability` keeps its name. Stored experiments, the calibration and the tournament read it, so a rename breaks old payloads.

### `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/decision_answer_judge.py` (new)

```python
CONTEXT_PASSAGE_CHARACTERS = 2000
NO_CONTEXT = "(no passages were retrieved)"

JUDGE_QUESTIONS: dict[JudgeCriterion, DecisionQuestion] = {
    "correctness_probability": DecisionQuestion(
        question_id="correctness_probability",
        instructions=(
            "Does `answer` state the same key facts as `expected_answer` for `question`, "
            "without contradicting it? Extra correct detail is fine. When `expected_answer` "
            "says the topic is not covered, `answer` must also decline."
        ),
        criteria={
            "true": "No key fact of expected_answer is wrong or contradicted in answer.",
            "false": "A key fact is wrong or contradicted, or answer invents an answer "
            "that expected_answer says is not covered.",
        },
    ),
    "answer_completeness": DecisionQuestion(
        question_id="answer_completeness",
        instructions="Does `answer` include every key fact of `expected_answer`?",
        criteria={
            "true": "Every key fact of expected_answer appears in answer.",
            "false": "At least one key fact of expected_answer is missing from answer.",
        },
    ),
    "context_faithfulness": DecisionQuestion(
        question_id="context_faithfulness",
        instructions=(
            "Is every claim in `answer` supported by `context`? A refusal that says the "
            "context does not cover the question is faithful."
        ),
        criteria={
            "true": "Each claim of answer is stated or directly implied by context.",
            "false": "answer contains a claim that context does not support.",
        },
    ),
    "question_relevance": DecisionQuestion(
        question_id="question_relevance",
        instructions="Does `answer` address what `question` asks, without going off topic?",
        criteria={
            "true": "answer responds to the question that was asked.",
            "false": "answer responds to a different question or avoids it without reason.",
        },
    ),
}
REFERENCE_CRITERIA: frozenset[JudgeCriterion] = frozenset(
    {"correctness_probability", "answer_completeness"}
)
PROMPT_VERSION = sha256(
    json.dumps([question.model_dump() for question in JUDGE_QUESTIONS.values()], sort_keys=True)
    .encode()
).hexdigest()[:12]


def rendered_context(context_texts: Sequence[str]) -> str:
    if not context_texts:
        return NO_CONTEXT
    return "\n\n".join(
        f"[{position}] {text[:CONTEXT_PASSAGE_CHARACTERS]}"
        for position, text in enumerate(context_texts, start=1)
    )


class DecisionAnswerJudge(AnswerJudge):
    name = AnswerJudgeName.DECISION

    @property
    @override
    def prompt_version(self) -> str:
        return PROMPT_VERSION

    @override
    def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment:
        criteria = [
            criterion for criterion in JUDGE_QUESTIONS
            if request.expected_answer is not None or criterion not in REFERENCE_CRITERIA
        ]
        context = {
            "question": request.question,
            "answer": request.answer,
            "context": rendered_context(request.context_texts),
        }
        if request.expected_answer is not None:
            context["expected_answer"] = request.expected_answer
        try:
            decision = self._decision_model.decide(DecisionRequest(
                context=context,
                questions=tuple(JUDGE_QUESTIONS[criterion] for criterion in criteria),
            ))
        except DecisionFailedError as error:
            raise AnswerJudgeError(f"decision request failed: {error}") from error
        missing = [criterion for criterion in criteria if criterion not in decision.probabilities]
        if missing:
            raise AnswerJudgeError(f"decision has no answer for: {', '.join(missing)}")
        return AnswerJudgment(
            judge=self.name,
            prompt_version=PROMPT_VERSION,
            probabilities={criterion: decision.probabilities[criterion] for criterion in criteria},
            usage=decision.usage,
        )
```

> [!DECISION]
> The correctness question no longer requires completeness. Completeness is its own criterion, so a correct but partial answer shows as "correct, incomplete" and is no longer only "wrong".

> [!WARNING]
> Keep `PROMPT_VERSION` derived from the questions. A hand-written version string goes stale when someone edits a question.

### `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/answer_evaluator.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/evaluators/answer_evaluator.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/evaluators/answer_evaluator.py
@@ -74,15 +74,17 @@ class AnswerEvaluator:
 class AnswerEvaluator:
     def __init__(
         self,
         *,
         hallucination_detector: HallucinationDetector,
         embedding_model: EmbeddingModel,
+        judge: AnswerJudge | None,
         metrics: Sequence[Metric],
         gates: Sequence[Gate],
         tracing: TracingRuntime | None = None,
     ) -> None:
         self._hallucination_detector = hallucination_detector
         self._embedding_model = embedding_model
+        self._judge = judge
         self._metrics = tuple(metrics)
@@ -90,15 +92,18 @@ class AnswerEvaluator:
     def evaluate(self, request: AnswerEvaluationRequest) -> AnswerEvaluation:
         result = request.result
         collection_errors: list[str] = []
         answer_prose = strip_citations(result.answer)
+        judgment, judgment_error = self._judged(request, answer_prose)
         evidence = EvaluationEvidence(
             result=result,
             case=request.case,
             answer_prose=answer_prose,
             answer_is_refusal=is_refusal(result.answer),
             unsupported_figures=tuple(
                 unsupported_figures(result.answer, result.query, result.chunks)
             ),
             hallucination=self._detected_hallucinations(result, answer_prose, collection_errors),
             context_similarity=self._context_similarity(result, collection_errors),
+            judgment=judgment,
+            judgment_error=judgment_error,
         )
@@ -128,6 +133,7 @@ class AnswerEvaluator:
             evaluation_errors=(*collection_errors, *metric_errors.values()),
             metric_errors=metric_errors,
             metric_reasons=metric_reasons,
+            judge_usage=judgment.usage if judgment else None,
         )
+
+    @property
+    def judge_identity(self) -> tuple[str, str] | None:
+        if self._judge is None:
+            return None
+        return self._judge.model_name, self._judge.prompt_version
+
+    def _judged(
+        self, request: AnswerEvaluationRequest, answer_prose: str
+    ) -> tuple[AnswerJudgment | None, str | None]:
+        if self._judge is None:
+            return None, None
+        try:
+            return self._judge.judge(AnswerJudgmentRequest(
+                question=request.result.query,
+                answer=answer_prose,
+                context_texts=tuple(chunk.text for chunk in request.result.chunks),
+                expected_answer=request.case.expected_answer if request.case else None,
+            )), None
+        except AnswerJudgeError as error:
+            return None, str(error)
```

### `packages/rag-sdk/src/rag_sdk/evaluation/metrics/judged.py` (new)

```python
class JudgedCriterion(Metric):
    criterion: ClassVar[JudgeCriterion]

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if evidence.judgment_error is not None:
            raise EvaluationFailedError(evidence.judgment_error)
        if evidence.judgment is None:
            return MetricReading()
        probability = evidence.judgment.probabilities.get(self.criterion)
        if probability is None:
            return MetricReading()
        return MetricReading(
            value=probability,
            reason=f"JEV probability that {self.criterion.replace('_', ' ')} holds: {probability:.2f}",
        )


class JudgedCorrectness(JudgedCriterion):
    name = "correctness_probability"
    criterion = "correctness_probability"
    requires_reference = True

# JudgedCompleteness (answer_completeness, requires_reference = True),
# JudgedFaithfulness (context_faithfulness) and JudgedRelevance (question_relevance) follow the same shape.
```

## Contracts

```python
class AnswerJudge(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[AnswerJudgeName]

    @final
    def judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment: ...  # opens the span "evaluation.answer_judgment"

    @property
    @abstractmethod
    def prompt_version(self) -> str: ...

    @abstractmethod
    def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment: ...

# AnswerEvaluation.judge_usage: ModelUsage | None   (module 03 sums it into Experiment.judge)
# AnswerEvaluator.judge_identity -> (model_name, prompt_version) | None   (modules 03 and 05)
# New metric names: answer_completeness, context_faithfulness, question_relevance
```
