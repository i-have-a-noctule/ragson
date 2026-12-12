# Server: evaluators in experiments

| | |
|---|---|
| **What changes** | An experiment runs the evaluators it picked on every answer, and Re-score can change them. |
| **Who notices** | The web console and the MCP server, through `POST /experiments` and `POST /experiments/{id}/rescore`. |
| **Files** | 1 new · 9 edited · 0 deleted |
| **Depends on** | [SDK: custom evaluators](../01-sdk-custom-evaluators/spec.md), [Server: evaluator library](../02-server-evaluator-library/spec.md) |

## Today → Proposed

**Today.** Every answer gets the judge, the metrics and the gates. Nothing else scores it, and Re-score always reuses the stored judge.

**Proposed.** `ExperimentRequest.evaluators` picks 0 to 8 evaluators. The experiment keeps a full copy of each. After the judge, each evaluator makes one decision call per answer, and its score lands in `custom_metrics` and in the scorecards. Re-score takes an optional new set.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `+14 −0` | Adds `evaluators` to the request and the experiment, the evaluator cost, and the custom scoring on the executions. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `+10 −1` | `_evaluate_run` applies the custom scoring; `submit_rescore_job` takes a new evaluator set. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+25 −2` | Resolves the evaluators and builds the custom scoring in both plans. |
| `apps/server/src/rag_server/application/evaluation/custom_scoring.py` | `NEW` | `~+75` | `CustomScoring.scored`: runs each evaluator, keeps its own error. |
| `apps/server/src/rag_server/application/jobs/errors.py` | `EDIT` | `~+8 −0` | Adds `CustomEvaluatorsNeedDecisionModelError`. |
| `apps/server/src/rag_server/application/testsets/service.py` | `EDIT` | `~+1 −0` | `evaluation_case` keeps the category. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+8 −1` | `get_batch_execution` builds a `DecisionCustomEvaluator` when a decision model exists. |
| `apps/server/src/rag_server/api/experiments/dependencies.py` | `EDIT` | `~+15 −2` | Injects the evaluator library and maps the new errors. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `~+10 −3` | The rescore route reads an optional `RescoreRequest`. |
| `apps/server/src/rag_server/api/experiments/schemas.py` | `EDIT` | `~+5 −0` | Adds `RescoreRequest`. |

## Steps

### Unit 7 — `feat(experiments): run custom evaluators in experiments`

- [ ] **1. Keep the category on the case.** Pass `category=case.category` in `evaluation_case`.
    - *Done when* an `EvaluationCase` built from a categorised testset case has its category.
- [ ] **2. Extend the schemas.** Apply the `jobs/schemas.py` diff. Set `MAXIMUM_EVALUATORS = 8`.
    - *Done when* an old experiment payload without `evaluators` loads, and a request with the same evaluator twice fails with 422.
- [ ] **3. Add the custom scoring.** Create `CustomScoring` in `application/evaluation/custom_scoring.py`. For each evaluator it builds the variables, calls `evaluate_answer`, and writes the score, the reason or the error under `custom:<id>`.
    - *Done when* one evaluator that raises `CustomEvaluatorError` leaves an error for its key and a score for the other keys.
- [ ] **4. Build the custom evaluator.** In `get_batch_execution`, build one `DecisionCustomEvaluator` from the decision key, next to the judge.
    - *Done when* `BatchExecution.custom_evaluator` is `None` only when no decision model is configured.
- [ ] **5. Plan the evaluators.** `plan_experiment_execution` takes `resolve_evaluators`, resolves `request.evaluators`, and refuses them when `custom_evaluator` is `None`. The experiment stores the copies.
    - *Done when* `POST /experiments` with an evaluator and no decision model returns 422 that says "custom evaluators need a decision model".
- [ ] **6. Score each answer.** Apply the `_evaluate_run` diff. Sum the custom usage into `JudgeProvenance.evaluator_cost_usd` in `_judge_provenance`.
    - *Done when* a finished experiment with one evaluator has a `custom:<id>` summary in every scorecard.
- [ ] **7. Regenerate the wire types.** Run `pnpm generate:api`.
    - *Done when* `make check-api-contract` passes.

> [!WARNING]
> Do not catch `ProviderAuthenticationError` in the custom scoring. Authentication errors always propagate, so a bad key fails the run instead of filling every answer with an error.

### Unit 8 — `feat(experiments): pick evaluators on rescore`

- [ ] **8. Accept a new set.** Add `RescoreRequest(evaluators: list[EvaluatorChoice] | None = None)`. The route resolves it and passes it to `submit_rescore_job`.
    - *Done when* a rescore with no body reuses the stored copies.
- [ ] **9. Replace the stored copies only on success.** `_apply_rescore` sets `experiment.evaluators` to the new set. `_rescore_failure` reports a failure when an evaluated answer has no entry for one evaluator key.
    - *Done when* a rescore that fails on one answer keeps the old evaluators and the old scores.
- [ ] **10. Regenerate the wire types.** Run `pnpm generate:api`.
    - *Done when* `make check-api-contract` passes.

## Changes

> [!NOTE]
> Snippets are orientative. The diffs leave out the new imports.

### `apps/server/src/rag_server/application/jobs/schemas.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/schemas.py
+++ b/apps/server/src/rag_server/application/jobs/schemas.py
@@ -110,2 +110,5 @@ class ExperimentRequest
     max_concurrent_runs: int | None = Field(default=None, ge=1, le=MAXIMUM_CONCURRENT_RUNS)
     provider_max_attempts: int | None = Field(default=None, ge=1, le=MAXIMUM_PROVIDER_ATTEMPTS)
+    evaluators: list[EvaluatorChoice] = Field(
+        default_factory=list[EvaluatorChoice], max_length=MAXIMUM_EVALUATORS
+    )
@@ -129,1 +132,8 @@ class ExperimentRequest
         return self
+
+    @model_validator(mode="after")
+    def evaluators_are_unique(self) -> Self:
+        chosen = [(choice.source, choice.evaluator_id) for choice in self.evaluators]
+        if len(chosen) != len(set(chosen)):
+            raise ValueError("each evaluator can be chosen once")
+        return self
@@ -161,5 +171,6 @@ class JudgeProvenance
 class JudgeProvenance(BaseModel):
     model: str
     prompt_version: str
     judged_answer_count: int
     cost_usd: float | None
+    evaluator_cost_usd: float | None = None
@@ -184,1 +195,2 @@ class Experiment
     judge: JudgeProvenance | None = None
+    evaluators: list[StoredEvaluator] = Field(default_factory=list[StoredEvaluator])
@@ -231,1 +243,2 @@ class BatchExecution
     vector_store: StoreProvenance | None = None
+    custom_evaluator: CustomEvaluator | None = None
@@ -256,1 +269,2 @@ class ExperimentExecution
     stores_used: tuple[StoreProvenance, ...] = ()
+    custom_scoring: CustomScoring = NO_CUSTOM_SCORING
```

> [!DECISION]
> The experiment keeps a full `StoredEvaluator` copy, like `Contender.answer_approach`. A later edit or delete of the saved evaluator never changes a saved experiment.

### `apps/server/src/rag_server/application/jobs/service.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/service.py
+++ b/apps/server/src/rag_server/application/jobs/service.py
@@ -279,6 +279,11 @@ async def _evaluate_run
         run.evaluation = await run_in_worker(
             execution.runtime,
             execution.evaluator.evaluate,
             AnswerEvaluationRequest(result=result, case=case),
         )
+        run.evaluation = await run_in_worker(
+            execution.runtime,
+            execution.custom_scoring.scored,
+            CustomScoringRequest(evaluation=run.evaluation, result=result, case=case),
+        )
     except RagSdkError as error:
@@ -702,12 +707,16 @@ def submit_rescore_job
 def submit_rescore_job(
     experiment: Experiment,
     *,
+    evaluators: tuple[StoredEvaluator, ...] | None,
     execution_for: ExecutionForSelections,
     runtime: ExperimentRuntime,
     experiments_registry: JobRegistry[Experiment],
     store: ExperimentStore,
 ) -> Experiment:
     _ensure_rescorable(experiment, experiments_registry)
     execution = plan_rescore_execution(
-        experiment, execution_for(experiment.provider_selections, None), runtime
+        experiment,
+        execution_for(experiment.provider_selections, None),
+        runtime,
+        evaluators=tuple(experiment.evaluators) if evaluators is None else evaluators,
     )
```

> [!DECISION]
> The custom scoring runs after the judge, in the same worker slot of the run. A run with no evaluators gets `NO_CUSTOM_SCORING`, which returns the evaluation unchanged.

### `apps/server/src/rag_server/application/evaluation/custom_scoring.py` (new)

```python
@dataclass(frozen=True)
class CustomScoringRequest:
    evaluation: AnswerEvaluation
    result: RAGResult
    case: EvaluationCase


@dataclass(frozen=True)
class CustomScoring:
    evaluators: tuple[StoredEvaluator, ...]
    custom_evaluator: CustomEvaluator | None

    def scored(self, request: CustomScoringRequest) -> AnswerEvaluation:
        if not self.evaluators or self.custom_evaluator is None:
            return request.evaluation
        variables = evaluator_variables(
            question=request.result.query,
            answer=answer_prose_of(request.result),
            context_texts=tuple(chunk.text for chunk in request.result.chunks),
            expected_answer=request.case.expected_answer,
            category=request.case.category,
            expected_source_paths=request.case.expected_source_paths,
        )
        scores, reasons, errors, usages = {}, {}, {}, []
        for evaluator in self.evaluators:
            key = evaluator.as_definition().metric_key
            try:
                outcome = self.custom_evaluator.evaluate_answer(
                    CustomEvaluationRequest(evaluator=evaluator.as_definition(), variables=variables)
                )
            except CustomEvaluatorError as error:
                scores[key], errors[key] = None, str(error)
                continue
            scores[key], reasons[key] = outcome.score, outcome.reason
            usages.extend([outcome.usage] if outcome.usage else [])
        return request.evaluation.model_copy(update={
            "custom_metrics": scores, "custom_metric_reasons": reasons,
            "custom_metric_errors": errors, "custom_usage": summed_usage(usages),
        })


NO_CUSTOM_SCORING: Final = CustomScoring(evaluators=(), custom_evaluator=None)
```

> [!WARNING]
> Reuse the citation stripping of `AnswerEvaluator` for `answer_prose_of`. Do not write a second stripping rule.

## Contracts

```python
# POST /experiments body (ExperimentRequest) adds:
evaluators: list[EvaluatorChoice] = []          # max 8, unique (source, evaluator_id)

# Experiment adds:
evaluators: list[StoredEvaluator] = []          # full copies, see module 02
judge.evaluator_cost_usd: float | None

# Each StrategyRun.evaluation (AnswerEvaluation) adds, keyed "custom:<evaluator_id>":
custom_metrics: dict[str, float | None]         # None = not applicable or failed
custom_metric_reasons: dict[str, str]
custom_metric_errors: dict[str, str]
custom_usage: ModelUsage | None

# Each StrategyScorecard.metrics / by_category / difference_from_baseline may hold "custom:<evaluator_id>".

# POST /experiments/{id}/rescore body (optional):
class RescoreRequest(BaseModel):
    evaluators: list[EvaluatorChoice] | None = None   # None = keep the stored copies
```
