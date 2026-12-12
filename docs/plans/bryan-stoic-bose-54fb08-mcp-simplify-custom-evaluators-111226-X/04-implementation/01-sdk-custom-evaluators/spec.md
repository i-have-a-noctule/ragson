# SDK: custom evaluators

| | |
|---|---|
| **What changes** | The SDK can score one answer with a user-written evaluator through the decision model. |
| **Who notices** | Nobody (internal). The server modules use it. |
| **Files** | 3 new · 4 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The `DecisionAnswerJudge` asks four fixed questions. Metric keys are closed literals, so a user-defined score has no place to live.

**Proposed.** A `CustomEvaluator` component renders the instruction of an evaluator with the case values and asks the decision model one pass/fail question. Its score goes to `AnswerEvaluation.custom_metrics` under the key `custom:<evaluator_id>`, and scorecards accept that key.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py` | `EDIT` | `+53 −1` | Adds `CustomMetricKey`, the custom fields of `AnswerEvaluation`, `EvaluationCase.category` and the custom evaluator DTOs. |
| `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py` | `EDIT` | `+1 −0` | `scorecard_values` includes `custom_metrics`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/base.py` | `EDIT` | `~+28 −0` | Adds the `CustomEvaluator` ABC with the final `evaluate_answer`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/errors.py` | `EDIT` | `~+4 −0` | Adds `CustomEvaluatorError`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/evaluator_prompts.py` | `NEW` | `+65` | Placeholder names, parsing, rendering and the version hash. |
| `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/decision_custom_evaluator.py` | `NEW` | `~+55` | `DecisionCustomEvaluator`: one decision call per answer. |
| `packages/rag-sdk/src/rag_sdk/evaluation/built_in_evaluators.py` | `NEW` | `~+110` | Four built-in evaluators and two sample answers. |

## Steps

### Unit 1 — `feat(evaluation): add custom evaluator contracts and metric keys`

- [ ] **1. Add the custom metric key.** Add `CUSTOM_METRIC_PREFIX` and `CustomMetricKey` to `schemas.py`. Add `CustomMetricKey` to the `ScorecardMetric` union.
    - *Done when* `StrategyScorecard.model_validate` accepts `metrics={"custom:concise": ...}` and rejects `"custom:"`.
- [ ] **2. Add the custom fields of an evaluation.** Add `custom_metrics`, `custom_metric_reasons`, `custom_metric_errors` and `custom_usage` to `AnswerEvaluation`, all with empty defaults.
    - *Done when* a stored experiment JSON without these fields still validates.
- [ ] **3. Add the category to the case.** Add `category: str | None = None` to `EvaluationCase`.
    - *Done when* `pyright` passes on `packages/rag-sdk`.
- [ ] **4. Add the evaluator DTOs.** Add `EvaluatorVariables`, `CustomEvaluatorName`, `CustomEvaluatorDefinition`, `CustomEvaluationRequest` and `CustomEvaluationResult`.
    - *Done when* the shapes match the Contracts section.
- [ ] **5. Count custom scores in scorecards.** Spread `evaluation.custom_metrics` into the measured metrics of `scorecard_values`.
    - *Done when* `build_scorecards` returns a `custom:<id>` summary for answers that carry one.

> [!WARNING]
> Do not add `custom:*` names to `ReferenceFreeMetric` or `ReferenceMetric`. Those literals are closed and stored experiments validate against them.

### Unit 2 — `feat(evaluation): score answers with a decision custom evaluator`

- [ ] **6. Add the placeholder module.** Create `evaluator_prompts.py` with `EVALUATOR_VARIABLE_NAMES`, `placeholders_of`, `unknown_placeholders`, `rendered_instruction` and `evaluator_version`.
    - *Done when* `rendered_instruction("Q: {{question}}", variables)` returns the question text in place of the placeholder.
- [ ] **7. Add the base component.** Add `CustomEvaluator(ModelBackedComponent)` to `base.py`. The final `evaluate_answer` opens the span `custom_evaluation` and calls the hook `_evaluate_answer`.
    - *Done when* the class follows the family contract: one request DTO, one result DTO, `@final` public method.
- [ ] **8. Add the decision implementation.** Create `DecisionCustomEvaluator`. It returns a not-applicable result when a used placeholder has no value. Otherwise it makes one `decide` call with one `DecisionQuestion`.
    - *Done when* a fake decision model that returns `0.8` gives `score=0.8` and a reason that names the evaluator.
- [ ] **9. Add the error.** Add `CustomEvaluatorError(EvaluationError)` and wrap `DecisionFailedError` in it.
    - *Done when* a failed decision call raises `CustomEvaluatorError` with the cause.

### Unit 3 — `feat(evaluation): ship built-in evaluators and sample answers`

- [ ] **10. Add the built-in evaluators.** Create `built_in_evaluators.py` with `BUILT_IN_EVALUATORS` and `BUILT_IN_EVALUATORS_BY_ID`: `concise`, `same_language`, `cites_a_source`, `safe_refusal`.
    - *Done when* every built-in instruction has no unknown placeholder.
- [ ] **11. Add the sample answers.** Add `EVALUATOR_SAMPLES`: two `EvaluatorSample` records, one good answer and one bad answer to the same question.
    - *Done when* both samples fill every variable, so every built-in evaluator applies to them.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
@@ -38,1 +38,5 @@
-ScorecardMetric = ReferenceFreeMetric | ReferenceMetric | CostMetric | Literal["gate_pass_rate"]
+CUSTOM_METRIC_PREFIX = "custom:"
+CustomMetricKey = Annotated[str, StringConstraints(pattern=r"^custom:[A-Za-z0-9_-]{1,64}$")]
+ScorecardMetric = (
+    ReferenceFreeMetric | ReferenceMetric | CostMetric | Literal["gate_pass_rate"] | CustomMetricKey
+)
@@ -60,5 +64,6 @@ class EvaluationCase
 class EvaluationCase(FrozenModel):
     case_id: str
     question: str
     expected_answer: str | None
     expected_source_paths: tuple[str, ...] = ()
+    category: str | None = None
@@ -165,2 +170,12 @@ class AnswerEvaluation
     metric_reasons: dict[MetricName, str] = Field(default_factory=dict[MetricName, str])
     judge_usage: ModelUsage | None = None
+    custom_metrics: dict[CustomMetricKey, float | None] = Field(
+        default_factory=dict[CustomMetricKey, float | None]
+    )
+    custom_metric_reasons: dict[CustomMetricKey, str] = Field(
+        default_factory=dict[CustomMetricKey, str]
+    )
+    custom_metric_errors: dict[CustomMetricKey, str] = Field(
+        default_factory=dict[CustomMetricKey, str]
+    )
+    custom_usage: ModelUsage | None = None
@@ -233,0 +248,37 @@
+
+
+class EvaluatorVariables(FrozenModel):
+    question: str
+    answer: str
+    passages: str
+    expected_answer: str | None = None
+    category: str | None = None
+    expected_sources: str | None = None
+
+
+class CustomEvaluatorName(StrEnum):
+    DECISION = "decision"
+
+
+class CustomEvaluatorDefinition(FrozenModel):
+    evaluator_id: str
+    name: str
+    instruction: str
+    pass_criterion: str
+    fail_criterion: str
+
+    @property
+    def metric_key(self) -> str:
+        return f"{CUSTOM_METRIC_PREFIX}{self.evaluator_id}"
+
+
+class CustomEvaluationRequest(FrozenModel):
+    evaluator: CustomEvaluatorDefinition
+    variables: EvaluatorVariables
+
+
+class CustomEvaluationResult(FrozenModel):
+    evaluator_id: str
+    score: Score | None
+    reason: str
+    usage: ModelUsage | None = None
```

> [!DECISION]
> Custom scores live in their own dict with namespaced keys. The closed literals stay unchanged, so old experiments load, and scorecards treat a custom key like any other metric.

> [!WARNING]
> Check every `match` or `dict[ScorecardMetric, ...]` literal lookup after the union widens. Pyright now sees `ScorecardMetric` as `str`, so an exhaustive check on its literals loses its guarantee.

### `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py
@@ -71,4 +71,5 @@ def scorecard_values
     measured_metrics: dict[ScorecardMetric, float | None] = {
         **evaluation.reference_free_metrics,
         **evaluation.reference_metrics,
+        **evaluation.custom_metrics,
     }
```

### `packages/rag-sdk/src/rag_sdk/evaluation/evaluator_prompts.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/evaluator_prompts.py
@@ -0,0 +1,65 @@
+import json
+import re
+from hashlib import sha256
+from typing import Final
+
+from rag_sdk.evaluation.schemas import CustomEvaluatorDefinition, EvaluatorVariables
+
+PLACEHOLDER_PATTERN: Final = re.compile(r"\{\{\s*([a-z_]+)\s*\}\}")
+EVALUATOR_VERSION_LENGTH: Final = 12
+EVALUATOR_VARIABLE_NAMES: Final = frozenset(EvaluatorVariables.model_fields)
+NO_VALUE: Final = "(none)"
+
+
+def placeholders_of(instruction: str) -> frozenset[str]:
+    return frozenset(match.group(1) for match in PLACEHOLDER_PATTERN.finditer(instruction))
+
+
+def unknown_placeholders(instruction: str) -> frozenset[str]:
+    return placeholders_of(instruction) - EVALUATOR_VARIABLE_NAMES
+
+
+def missing_values(instruction: str, variables: EvaluatorVariables) -> frozenset[str]:
+    values = variables.model_dump()
+    return frozenset(name for name in placeholders_of(instruction) if values.get(name) is None)
+
+
+def rendered_instruction(instruction: str, variables: EvaluatorVariables) -> str:
+    values = variables.model_dump()
+    return PLACEHOLDER_PATTERN.sub(
+        lambda match: values.get(match.group(1)) or NO_VALUE, instruction
+    )
+
+
+def evaluator_version(evaluator: CustomEvaluatorDefinition) -> str:
+    signature = json.dumps(
+        [evaluator.instruction, evaluator.pass_criterion, evaluator.fail_criterion]
+    )
+    return sha256(signature.encode()).hexdigest()[:EVALUATOR_VERSION_LENGTH]
+
+
+def evaluator_variables(
+    *,
+    question: str,
+    answer: str,
+    context_texts: tuple[str, ...],
+    expected_answer: str | None,
+    category: str | None,
+    expected_source_paths: tuple[str, ...],
+) -> EvaluatorVariables:
+    return EvaluatorVariables(
+        question=question,
+        answer=answer,
+        passages=rendered_passages(context_texts),
+        expected_answer=expected_answer,
+        category=category,
+        expected_sources="\n".join(expected_source_paths) or None,
+    )
+
+
+def rendered_passages(context_texts: tuple[str, ...]) -> str:
+    if not context_texts:
+        return "(no passages were retrieved)"
+    return "\n\n".join(
+        f"[{position}] {text}" for position, text in enumerate(context_texts, start=1)
+    )
```

> [!NOTE]
> `rendered_passages` repeats `rendered_context` of `decision_answer_judge.py`. Move that function here and import it in the judge, instead of two copies.

### `packages/rag-sdk/src/rag_sdk/evaluation/evaluators/decision_custom_evaluator.py` (new)

```python
class DecisionCustomEvaluator(CustomEvaluator):
    name = CustomEvaluatorName.DECISION

    def __init__(self, *, decision_model: DecisionModel, tracing: TracingRuntime | None = None) -> None: ...

    @override
    def _evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult:
        evaluator = request.evaluator
        missing = missing_values(evaluator.instruction, request.variables)
        if missing:
            return CustomEvaluationResult(
                evaluator_id=evaluator.evaluator_id,
                score=None,
                reason=f"not applicable: the case has no {', '.join(sorted(missing))}",
            )
        question = DecisionQuestion(
            question_id=evaluator.evaluator_id,
            instructions=rendered_instruction(evaluator.instruction, request.variables),
            criteria={"true": evaluator.pass_criterion, "false": evaluator.fail_criterion},
        )
        try:
            decision = self._decision_model.decide(
                DecisionRequest(context={"answer": request.variables.answer}, questions=(question,))
            )
        except DecisionFailedError as error:
            raise CustomEvaluatorError(f"decision request failed: {error}") from error
        score = decision.probabilities[evaluator.evaluator_id]
        return CustomEvaluationResult(
            evaluator_id=evaluator.evaluator_id,
            score=score,
            reason=f"{evaluator.name}: probability of pass {score:.2f}",
            usage=decision.usage,
        )
```

> [!DECISION]
> The decision request still sends `answer` as state, because `DecisionRequest.context` needs one key at least. The rendered instruction carries every value.

### `packages/rag-sdk/src/rag_sdk/evaluation/built_in_evaluators.py` (new)

```python
BUILT_IN_EVALUATORS: Final[tuple[BuiltInEvaluator, ...]] = (
    BuiltInEvaluator(
        evaluator_id="concise",
        name="Concise",
        description="The answer says what the question asks, with no filler.",
        instruction="Question: {{question}}\nAnswer: {{answer}}\nIs the answer concise?",
        pass_criterion="The answer gives what the question asks in a few sentences, with no repetition or filler.",
        fail_criterion="The answer repeats itself, adds unrelated detail or is much longer than needed.",
    ),
    # same_language, cites_a_source, safe_refusal
)
BUILT_IN_EVALUATORS_BY_ID: Final = {evaluator.evaluator_id: evaluator for evaluator in BUILT_IN_EVALUATORS}
EVALUATOR_SAMPLES: Final[tuple[EvaluatorSample, ...]] = (...)  # label "Good answer" and "Bad answer"
```

## Contracts

```python
CustomMetricKey = Annotated[str, StringConstraints(pattern=r"^custom:[A-Za-z0-9_-]{1,64}$")]

class EvaluatorVariables(FrozenModel):         # placeholder name = field name
    question: str
    answer: str                               # citations stripped
    passages: str                             # "[1] text\n\n[2] text"
    expected_answer: str | None = None
    category: str | None = None
    expected_sources: str | None = None       # one path per line

class CustomEvaluatorDefinition(FrozenModel):
    evaluator_id: str
    name: str
    instruction: str                          # holds {{placeholders}}
    pass_criterion: str
    fail_criterion: str
    # property metric_key -> "custom:<evaluator_id>"

class CustomEvaluationResult(FrozenModel):
    evaluator_id: str
    score: Score | None                       # None = not applicable
    reason: str
    usage: ModelUsage | None = None

class BuiltInEvaluator(FrozenModel):          # built_in_evaluators.py
    evaluator_id: str
    name: str
    description: str
    instruction: str
    pass_criterion: str
    fail_criterion: str
    def as_definition(self) -> CustomEvaluatorDefinition: ...

class EvaluatorSample(FrozenModel):
    sample_id: str                            # "good_answer" | "bad_answer"
    label: str
    variables: EvaluatorVariables

# evaluator_prompts.py
EVALUATOR_VARIABLE_NAMES: frozenset[str]
def unknown_placeholders(instruction: str) -> frozenset[str]: ...
def evaluator_version(evaluator: CustomEvaluatorDefinition) -> str: ...
def evaluator_variables(*, question, answer, context_texts, expected_answer, category, expected_source_paths) -> EvaluatorVariables: ...

# base.py
class CustomEvaluator(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[CustomEvaluatorName]
    @final
    def evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult: ...
```
