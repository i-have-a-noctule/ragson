# Web: evaluators in experiments

| | |
|---|---|
| **What changes** | New experiment picks evaluators, the result shows their scores, and Re-score can change them. |
| **Who notices** | The user, in the Experiments section. |
| **Files** | 3 new · 15 edited · 0 deleted |
| **Depends on** | [Server: evaluators in experiments](../03-server-experiment-evaluators/spec.md), [Web: the Evaluators tab and screens](../04-web-evaluators/spec.md) |

## Today → Proposed

**Today.** The form shows the judge as a fact and counts one judge call per answer. The result shows the four judge criteria and the fixed metrics. Re-score is one `ConfirmButton` that reuses the stored judge.

**Proposed.** The Setup step has an Evaluators field. The call estimate counts one call per evaluator per answer. The result adds an Evaluators group to the Scoreboard, a row group to the Compare answers drawer, the custom metrics to Categories, and the evaluators to Setup. Re-score opens a drawer that picks the evaluators and shows the call count.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/experiments/model/run-plan.ts` | `EDIT` | `+9 −5` | The estimate takes scoring calls per answer. |
| `apps/web-frontend-ui/src/features/experiments/model/custom-metrics.ts` | `NEW` | `~+60` | `isCustomMetric`, `evaluatorOfMetric`, `customScoreboardGroup`, `customMetricLabel`. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-types.ts` | `EDIT` | `~+4 −0` | `ExperimentDraft.evaluators`, the `StoredEvaluator` alias. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts` | `EDIT` | `~+2 −0` | Sends `evaluators` when the list is not empty. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentForm.tsx` | `EDIT` | `~+30 −4` | The Evaluators field in Setup and the new call text. |
| `apps/web-frontend-ui/src/features/evaluators/ui/EvaluatorChecklist.tsx` | `NEW` | `~+90` | Checkboxes of built-in and saved evaluators, with a Manage link. |
| `apps/web-frontend-ui/src/features/evaluators/index.ts` | `EDIT` | `~+1 −0` | Exports `EvaluatorChecklist`. |
| `apps/web-frontend-ui/src/features/experiments/model/scoreboard-columns.ts` | `EDIT` | `~+10 −3` | `visibleGroups` appends the custom group. |
| `apps/web-frontend-ui/src/features/experiments/model/metric-displays.ts` | `EDIT` | `~+8 −2` | `metricLabelOf` names a custom metric by its evaluator. |
| `apps/web-frontend-ui/src/features/experiments/model/metric-explainers.ts` | `EDIT` | `~+20 −3` | A custom key opens a custom explainer, not Correct. |
| `apps/web-frontend-ui/src/features/experiments/ui/MetricExplainerDrawer.tsx` | `EDIT` | `~+30 −2` | Renders the instruction and the criteria of an evaluator. |
| `apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts` | `EDIT` | `~+25 −2` | `evaluatorRowsOf` reads `custom_metrics`, reasons and errors. |
| `apps/web-frontend-ui/src/features/experiments/ui/CompareAnswersDrawer.tsx` | `EDIT` | `~+12 −0` | An Evaluators heading under Judge. |
| `apps/web-frontend-ui/src/features/experiments/ui/CategoriesView.tsx` | `EDIT` | `~+6 −2` | The metric select lists custom metrics. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-setup.ts` | `EDIT` | `~+10 −0` | The shared settings list the evaluators with their version. |
| `apps/web-frontend-ui/src/features/experiments/ui/RescoreDrawer.tsx` | `NEW` | `~+110` | Level 3: the checklist, the call count, `primary` Re-score. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `~+15 −10` | Re-score opens the drawer (`?rescore=1`). |
| `apps/web-frontend-ui/src/features/experiments/api/experiment-mutations.ts` | `EDIT` | `~+6 −3` | `useRescoreExperiment` sends the body. |

## What the user sees

```text
New experiment · Setup                        Result · Scoreboard
Name           [Chunk size sweep      ]       JUDGE        Correct  Complete  Faithful
Knowledge base [Policies            ▾]        Baseline     81%      77%       90%
Test set       [Policy questions    ▾]        Small chunks 84%      79%       88%
Evaluators     ☑ Concise                      EVALUATORS   Concise ⓘ  Names the policy ⓘ
               ☐ Same language                Baseline     62%        71%
               ☑ Names the policy number      Small chunks 70%        74%
               Manage evaluators →            (ⓘ opens the evaluator explainer)

Step 2 footer: About 420 model calls, one judge call and 2 evaluator calls per answer included

Re-score drawer (level 3)
┌ Re-score answers ───────────────────────────────┐
│ The judge and the evaluators score every stored │
│ answer again.                                   │
│ ☑ Concise   ☑ Names the policy number  ☐ Same … │
│ 60 answers × 3 calls = 180 decision calls       │
│                    [Cancel] [↻ Re-score 60 answers] │
└─────────────────────────────────────────────────┘
```

## Steps

### Unit 12 — `feat(experiments): pick evaluators in a new experiment`

- [ ] **1. Count the scoring calls.** Apply the `run-plan.ts` diff. The form passes `scoringCallsPerAnswer(correctnessJudge !== null, evaluators.length)`.
    - *Done when* two evaluators and a judge on 10 cases and 2 contenders add 60 calls to the estimate.
- [ ] **2. Add the checklist.** Create `EvaluatorChecklist` in `features/evaluators`. It lists built-ins first, then saved ones, as `OptionCheckbox` rows, with "Manage evaluators" (`ArrowRightIcon` last) to `/prompts?tab=evaluators`.
    - *Done when* the checklist disables every box and names the reason when the decision model is missing.
- [ ] **3. Add the field and the request.** Add `evaluators` to `ExperimentDraft` and to the request body. Put the field in the Setup step, after the test set.
    - *Done when* Start sends `evaluators: [{source, evaluator_id}]`, and the call text reads "one judge call and 2 evaluator calls per answer included".

### Unit 13 — `feat(experiments): show custom evaluator scores`

- [ ] **4. Add the custom metric model.** Create `custom-metrics.ts`. `customScoreboardGroup(evaluators)` builds one column per evaluator, labelled with the evaluator name, formatted as a percentage.
    - *Done when* a custom key with no stored evaluator shows its raw id as the label.
- [ ] **5. Show the Scoreboard group.** `visibleGroups(scorecards, evaluators)` appends the Evaluators group after Judge. Each header has an info `IconButton` that opens the explainer at that metric.
    - *Done when* the Scoreboard of an experiment with one evaluator has an Evaluators group, and an experiment with none has no such group.
- [ ] **6. Explain a custom metric.** `explainedTopicOf` returns a custom topic for a `custom:` key. `MetricExplainerDrawer` renders its instruction, pass and fail criteria, and version.
    - *Done when* the info button of a custom column never opens the Correct explainer.
- [ ] **7. Show the scores per answer.** `evaluatorRowsOf` builds rows from `custom_metrics`, with the reason as the title and the error with `AlertIcon`. The Compare answers drawer shows them under an Evaluators heading.
    - *Done when* a not-applicable evaluator shows "Not applicable" with its reason, in a neutral tone.
- [ ] **8. Add the metrics to Categories and Setup.** The Categories metric `Select` adds an Evaluators group. The Setup shared settings list each evaluator with its version.
    - *Done when* Categories shows the per-category mean of a custom metric.

### Unit 14 — `feat(experiments): pick evaluators on rescore`

- [ ] **9. Add the Re-score drawer.** Re-score in the page header becomes a `quiet` button with `RefreshIcon` that opens `RescoreDrawer` (`?rescore=1`). The drawer shows the checklist with the stored evaluators checked and the decision call count. Its `primary` footer action is "Re-score N answers".
    - *Done when* the request body holds the checked evaluators, and the drawer closes on success.
- [ ] **10. Send the body.** `useRescoreExperiment` posts `{evaluators}`. It sends no body when the set equals the stored set.
    - *Done when* a rescore with no change sends no body.

> [!WARNING]
> The Re-score drawer replaces the `ConfirmButton`. Keep the second step: the drawer itself is the confirm, and it shows the call count before the click (`DESIGN.md` section 8, rule 11).

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/model/run-plan.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/run-plan.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/run-plan.ts
@@ -28,5 +28,5 @@ export interface ModelCallEstimate
 export interface ModelCallEstimate {
-	/** Answering calls plus one judge call per answer. */
+	/** Answering calls plus the judge and evaluator calls of every answer. */
 	total: number;
 	isUpperBound: boolean;
 }
@@ -34,19 +34,23 @@ export function modelCallEstimate
 /**
  * An estimate of the paid model calls before Start: every contender's calls on every question,
- * and one judge call per answer. Agentic architectures loop, so their count is an upper bound.
+ * and the scoring calls of every answer. Agentic architectures loop, so their count is an upper bound.
  */
 export function modelCallEstimate(
 	caseCount: number,
 	contenders: readonly ContenderCallPlan[],
-	isJudged: boolean,
+	scoringCallsPerAnswer: number,
 ): ModelCallEstimate {
 	const answering = contenders.reduce(
 		(total, contender) => total + contender.callsPerQuestion * caseCount,
 		0,
 	);
-	const judging = isJudged ? caseCount * contenders.length : 0;
+	const scoring = scoringCallsPerAnswer * caseCount * contenders.length;
 	return {
-		total: answering + judging,
+		total: answering + scoring,
 		isUpperBound: contenders.some((contender) => contender.isUpperBound),
 	};
 }
+
+/** One judge call per answer when a judge is set, plus one call per evaluator. */
+export const scoringCallsPerAnswer = (isJudged: boolean, evaluatorCount: number) =>
+	(isJudged ? 1 : 0) + evaluatorCount;
```

> [!WARNING]
> Update every caller of `modelCallEstimate` in the same unit. The third parameter changes from a boolean to a number.

### `apps/web-frontend-ui/src/features/experiments/model/custom-metrics.ts` (new)

```ts
export const CUSTOM_METRIC_PREFIX = "custom:"; // Mirrors CUSTOM_METRIC_PREFIX in rag_sdk/evaluation/schemas.py.

export const isCustomMetric = (metric: string): boolean => metric.startsWith(CUSTOM_METRIC_PREFIX);

export const evaluatorOfMetric = (
	metric: string,
	evaluators: readonly StoredEvaluator[],
): StoredEvaluator | undefined =>
	evaluators.find((evaluator) => `${CUSTOM_METRIC_PREFIX}${evaluator.evaluator_id}` === metric);

export function customScoreboardGroup(evaluators: readonly StoredEvaluator[]): ScoreboardGroup | null {
	if (evaluators.length === 0) return null;
	return {
		id: "evaluators",
		label: "Evaluators",
		icon: ScaleIcon,
		columns: evaluators.map((evaluator) =>
			column(`${CUSTOM_METRIC_PREFIX}${evaluator.evaluator_id}`, evaluator.name, evaluator.description, "higher", "percent"),
		),
	};
}
```

### UI checks

| Item | Rule | Role, rung or level |
|---|---|---|
| Evaluators checklist | Earned containers | Controls (option rows); no frame around the list. |
| Manage evaluators | Button ladder | `text` link with `ArrowRightIcon` last. |
| Re-score (header) | Button ladder | `quiet` with `RefreshIcon`; opens a level 3 drawer. Not the primary action of the screen. |
| Re-score N answers | Button ladder | `primary` in the drawer footer. |
| Re-score drawer | Navigation levels | Level 3, opened from a level 2 screen, opens nothing. |
| Evaluators group | Predictability | One name per evaluator on every view (its saved name). Scores are percentages. |
| Verdict | Predictability | Unchanged: Correct only. The Evaluators group crowns no winner; the best value of a column is violet like any column. |
| Not applicable, failed | Predictability | Not applicable is neutral. A failed call is Coral with `AlertIcon`. |
| Call count | Predictability | Shown before Start and before Re-score. |
