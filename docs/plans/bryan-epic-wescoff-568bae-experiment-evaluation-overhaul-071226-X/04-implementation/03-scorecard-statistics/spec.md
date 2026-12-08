# Scorecard statistics

| | |
|---|---|
| **What changes** | Scorecards add p50, p90 and p99, coverage, the pipeline cost, latency per stage and summaries per category. The experiment records its judge. |
| **Who notices** | The person who compares contenders: the API has the numbers for the new Scoreboard, Latency and Categories tabs. |
| **Files** | 0 new · 7 edited · 0 deleted |
| **Depends on** | [Judge criteria](../01-judge-criteria/spec.md) (`judge_usage`, `judge_identity`) |

## Today → Proposed

**Today.** A `MetricSummary` holds a mean, a bootstrap CI and a sample count. Latency is one total mean. Cost, stages and categories have no summary, and the experiment does not record which judge scored it.

**Proposed.** Each summary also holds p50, p90, p99 and the total run count. Each scorecard holds `cost_usd`, one latency summary per component and one set of summaries per category. `Experiment.judge` records the model, the prompt version, the judged answer count and the judge cost.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py` | `EDIT` | `+22 −1` | New fields on `MetricSummary`, `StrategyScorecard` and `ScoredAnswer`. Adds `cost_usd`. |
| `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py` | `EDIT` | `+58 −12` | Percentiles, coverage, stage summaries and category summaries. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `~+16 −0` | Adds `JudgeProvenance`, `Experiment.judge`, `Experiment.rescored_at` and `ExperimentComparison.judge_changed`. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `+40 −8` | `_scored_answers` fills the new fields. A new `_finished_scoring` builds the scorecards, the calibration and the judge record. |
| `packages/rag-sdk/tests/test_evaluation_aggregation.py` | `EDIT` | `~+40 −0` | Percentiles, coverage, stages and categories on hand-made answers. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+120 −10` | Generated with `pnpm generate:api`. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-types.ts` | `EDIT` | `~+4 −0` | Aliases `JudgeProvenance` and `MetricSummary`. |

## Steps

### Unit 4 — `feat(evaluation): add latency percentiles, coverage, cost and breakdowns to scorecards`

- [x] **1. Extend the summary schemas.** Add `percentile_50`, `percentile_90`, `percentile_99` and `total_count` to `MetricSummary`, all with a `None` default. Add `cost_usd` to `CostMetric`.
    - *Done when* a stored experiment from before this change still loads (`model_validate_json` passes).
- [x] **2. Compute the percentiles.** Use linear interpolation on the sorted values in `summarize`. A single value gives the same number for every percentile.
    - *Done when* `[10, 20, 30, 40]` gives p50 25.0, p90 37.0 and p99 39.7.
- [x] **3. Add coverage.** `build_scorecards` takes `run_counts: Mapping[str, int]` and writes `total_count` on every summary of that contender.
    - *Done when* a contender with 8 scored runs out of 10 shows `sample_count=8` and `total_count=10`.
- [x] **4. Add the cost.** `ScoredAnswer.cost_usd` is the pipeline cost of the run. `scorecard_values` adds it only when it is known.
    - *Done when* a run with an unknown cost adds no `cost_usd` value.
- [x] **5. Add stage latency summaries.** `ScoredAnswer.latency_breakdown` holds the breakdown of the run. Summarize each component. Put the time that no component holds in `unattributed`.
    - *Done when* a run of 100 ms with 60 ms of `answer_generation` gives `unattributed` 40 ms.
- [x] **6. Add category summaries.** `ScoredAnswer.category` holds the category of the case. `StrategyScorecard.by_category` maps each category to its metric summaries. Cases with no category are not in this map.
    - *Done when* two categories give two keys, each with its own `sample_count`.

> [!WARNING]
> Use one seed per summary, not one seed for all of them. The bootstrap runs once per metric, category and contender, so a shared generator makes a result depend on the dict order.

### Unit 5 — `feat(experiments): record the judge identity and cost of an experiment`

- [x] **7. Add `JudgeProvenance`.** Add `Experiment.judge`, `Experiment.rescored_at` and `ExperimentComparison.judge_changed`, each with a default.
    - *Done when* `GET /experiments/{id}` returns `judge: null` for an old experiment.
- [x] **8. Fill the scored answers.** `_scored_answers` copies `category`, `cost_usd` and `latency_breakdown`. `_finished_scoring` builds the scorecards with the run counts, the calibration and the judge record.
    - *Done when* a finished experiment has a `judge` with a `judged_answer_count` equal to the count of runs that have `judge_usage`.
- [x] **9. Flag a judge change.** `build_experiment_comparison` sets `judge_changed` when the two judge records differ in model or prompt version.
    - *Done when* two experiments with different prompt versions give `judge_changed: true`.
- [x] **10. Regenerate the wire types.** Run `pnpm generate:api` and add the aliases in `experiment-types.ts`.
    - *Done when* `make check-api-contract` passes.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/evaluation/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/schemas.py
@@ -31,2 +31,2 @@
-CostMetric = Literal["latency_ms", "total_tokens"]
+CostMetric = Literal["latency_ms", "total_tokens", "cost_usd"]
 ScorecardMetric = ReferenceFreeMetric | ReferenceMetric | CostMetric | Literal["gate_pass_rate"]
@@ -140,15 +140,23 @@ class MetricSummary(FrozenModel):
 class MetricSummary(FrozenModel):
     mean: float
     confidence_interval_low: float
     confidence_interval_high: float
     sample_count: int
+    percentile_50: float | None = None
+    percentile_90: float | None = None
+    percentile_99: float | None = None
+    total_count: int | None = None
+
+
+LatencyStage = LatencyComponent | Literal["unattributed"]
 
 
 class StrategyScorecard(FrozenModel):
     contender_id: str
     strategy: StrategyName
     index_id: str
     metrics: dict[ScorecardMetric, MetricSummary]
     difference_from_baseline: dict[ScorecardMetric, MetricSummary] = Field(
         default_factory=dict[ScorecardMetric, MetricSummary]
     )
+    stage_latency: dict[LatencyStage, MetricSummary] = Field(
+        default_factory=dict[LatencyStage, MetricSummary]
+    )
+    by_category: dict[str, dict[ScorecardMetric, MetricSummary]] = Field(
+        default_factory=dict[str, dict[ScorecardMetric, MetricSummary]]
+    )
@@ -179,8 +187,11 @@ class ScoredAnswer(FrozenModel):
 class ScoredAnswer(FrozenModel):
     case_id: str
     contender_id: str
     strategy: StrategyName
     index_id: str
     evaluation: AnswerEvaluation
     latency_ms: float
     total_tokens: int
+    cost_usd: float | None = None
+    latency_breakdown: dict[LatencyComponent, float] = Field(default_factory=dict[LatencyComponent, float])
+    category: str | None = None
```

### `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py
+++ b/packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py
@@ -18,3 +18,4 @@
 BOOTSTRAP_RESAMPLE_COUNT = 1000
 CONFIDENCE_LEVEL = 0.95
 CORRECTNESS_THRESHOLD = 0.5
+UNATTRIBUTED_STAGE = "unattributed"
@@ -31,14 +32,30 @@ def summarize(values: list[float], *, random_seed: int) -> MetricSummary:
-def summarize(values: list[float], *, random_seed: int) -> MetricSummary:
+def _percentile(sorted_values: Sequence[float], fraction: float) -> float:
+    position = fraction * (len(sorted_values) - 1)
+    lower = math.floor(position)
+    upper = min(lower + 1, len(sorted_values) - 1)
+    return sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * (position - lower)
+
+
+def summarize(
+    values: list[float], *, random_seed: int, total_count: int | None = None
+) -> MetricSummary:
     generator = random.Random(random_seed)
     resampled_means = sorted(
         fmean(generator.choices(values, k=len(values))) for _ in range(BOOTSTRAP_RESAMPLE_COUNT)
     )
+    sorted_values = sorted(values)
     ...
     return MetricSummary(
         mean=fmean(values),
         confidence_interval_low=resampled_means[low_position],
         confidence_interval_high=resampled_means[high_position],
         sample_count=len(values),
+        percentile_50=_percentile(sorted_values, 0.50),
+        percentile_90=_percentile(sorted_values, 0.90),
+        percentile_99=_percentile(sorted_values, 0.99),
+        total_count=total_count,
     )
@@ -53,6 +70,8 @@ def scorecard_values(scored_answer: ScoredAnswer) -> dict[ScorecardMetric, float]:
     return {
         **{name: value for name, value in measured_metrics.items() if value is not None},
         "gate_pass_rate": 1.0 if evaluation.passed else 0.0,
         "latency_ms": scored_answer.latency_ms,
         "total_tokens": float(scored_answer.total_tokens),
+        **({"cost_usd": scored_answer.cost_usd} if scored_answer.cost_usd is not None else {}),
     }
+
+
+def stage_values(scored_answer: ScoredAnswer) -> dict[LatencyStage, float]:
+    attributed = sum(scored_answer.latency_breakdown.values())
+    return {
+        **scored_answer.latency_breakdown,
+        UNATTRIBUTED_STAGE: max(scored_answer.latency_ms - attributed, 0.0),
+    }
@@ -97,8 +118,9 @@ def build_scorecards(
 def build_scorecards(
-    scored_answers: list[ScoredAnswer], baseline_contender_id: str, *, random_seed: int
+    scored_answers: list[ScoredAnswer],
+    baseline_contender_id: str,
+    *,
+    run_counts: Mapping[str, int],
+    random_seed: int,
 ) -> list[StrategyScorecard]:
@@ -108,10 +130,16 @@ def build_scorecards(
             StrategyScorecard(
                 contender_id=contender_id,
                 strategy=first_answer.strategy,
                 index_id=first_answer.index_id,
-                metrics=_summaries(_metric_values(answers), random_seed=random_seed),
+                metrics=_summaries(
+                    _metric_values(answers),
+                    random_seed=random_seed,
+                    total_count=run_counts.get(contender_id),
+                ),
+                stage_latency=_stage_summaries(answers, random_seed=random_seed),
+                by_category=_category_summaries(answers, random_seed=random_seed),
                 difference_from_baseline=(
```

> [!DECISION]
> The stage keys are the backend `LatencyComponent` names. The frontend keeps the grouping into stages (`stage-latency.ts`), because percentiles of a sum cannot come from percentiles of the parts. The chart sums the means, and the table shows the percentiles per component.

> [!WARNING]
> Keep the bootstrap for the category summaries out of the hot path. Twenty metrics, eight categories and five contenders make 800 bootstraps of 1000 resamples. Measure the time once with `make bench-experiments`. If it takes more than 2 seconds, use 200 resamples for categories.

### `apps/server/src/rag_server/application/jobs/schemas.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/schemas.py
+++ b/apps/server/src/rag_server/application/jobs/schemas.py
@@ -141,2 +141,10 @@
+class JudgeProvenance(BaseModel):
+    model: str
+    prompt_version: str
+    judged_answer_count: int
+    cost_usd: float | None
+
+
 class Experiment(BaseModel):
@@ -158,4 +166,6 @@ class Experiment(BaseModel):
     calibration: CalibrationReport | None = None
+    judge: JudgeProvenance | None = None
     created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
     started_at: datetime | None = None
     finished_at: datetime | None = None
+    rescored_at: datetime | None = None
@@ -172,4 +182,5 @@ class ExperimentComparison(BaseModel):
 class ExperimentComparison(BaseModel):
     baseline: ExperimentSummary
     comparison: ExperimentSummary
     scorecard_differences: list[ScorecardDifference]
+    judge_changed: bool = False
```

### `apps/server/src/rag_server/application/jobs/service.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/service.py
+++ b/apps/server/src/rag_server/application/jobs/service.py
@@ -345,16 +345,42 @@ def _scored_answers(experiment: Experiment) -> list[ScoredAnswer]:
 def _scored_answers(experiment: Experiment) -> list[ScoredAnswer]:
     return [
         ScoredAnswer(
             case_id=case_result.case.case_id,
             contender_id=run.contender_id,
             strategy=run.strategy,
             index_id=run.index_id,
             evaluation=run.evaluation,
             latency_ms=run.result.latency_ms,
             total_tokens=run.result.token_usage.prompt_tokens
             + run.result.token_usage.completion_tokens,
+            cost_usd=run.result.token_usage.cost_usd,
+            latency_breakdown=run.result.latency_breakdown,
+            category=case_result.category,
         )
         for case_result in experiment.cases
         for run in case_result.runs
         if run.evaluation is not None and run.result is not None
     ]
+
+
+def _run_counts(experiment: Experiment) -> dict[str, int]:
+    return Counter(run.contender_id for case_result in experiment.cases for run in case_result.runs)
+
+
+def _judge_provenance(
+    experiment: Experiment, judge_identity: tuple[str, str] | None
+) -> JudgeProvenance | None:
+    if judge_identity is None:
+        return None
+    usages = [
+        run.evaluation.judge_usage
+        for case_result in experiment.cases
+        for run in case_result.runs
+        if run.evaluation is not None and run.evaluation.judge_usage is not None
+    ]
+    total = reduce(ModelUsage.plus, usages, ModelUsage())
+    model, prompt_version = judge_identity
+    return JudgeProvenance(
+        model=model,
+        prompt_version=prompt_version,
+        judged_answer_count=len(usages),
+        cost_usd=total.cost_usd,
+    )
+
+
+def _finished_scoring(experiment: Experiment, execution: ExperimentExecution) -> None:
+    scored_answers = _scored_answers(experiment)
+    experiment.scorecards = build_scorecards(
+        scored_answers,
+        experiment.baseline_contender_id,
+        run_counts=_run_counts(experiment),
+        random_seed=experiment.execution_tuning.random_seed,
+    )
+    experiment.calibration = build_calibration(scored_answers)
+    experiment.judge = _judge_provenance(experiment, execution.evaluator.judge_identity)
```

> [!NOTE]
> `_run_experiment` calls `_finished_scoring` in place of its inline `build_scorecards` and `build_calibration` calls. Module 04 calls it too.

## Contracts

```python
class MetricSummary(FrozenModel):
    mean: float
    confidence_interval_low: float
    confidence_interval_high: float
    sample_count: int            # scored values
    percentile_50: float | None = None
    percentile_90: float | None = None
    percentile_99: float | None = None
    total_count: int | None = None  # planned runs of the contender; None on old experiments

LatencyStage = LatencyComponent | Literal["unattributed"]

class StrategyScorecard(FrozenModel):
    ...
    stage_latency: dict[LatencyStage, MetricSummary] = {}
    by_category: dict[str, dict[ScorecardMetric, MetricSummary]] = {}

class JudgeProvenance(BaseModel):
    model: str
    prompt_version: str
    judged_answer_count: int
    cost_usd: float | None

# Experiment.judge: JudgeProvenance | None
# Experiment.rescored_at: datetime | None
# ExperimentComparison.judge_changed: bool
def _finished_scoring(experiment: Experiment, execution: ExperimentExecution) -> None: ...
```
