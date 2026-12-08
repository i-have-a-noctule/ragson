# Result screen

| | |
|---|---|
| **What changes** | The experiment result screen splits into five underline tabs: Overview, Scoreboard, Latency, Categories and Questions. |
| **Who notices** | The person who compares contenders on an experiment. |
| **Files** | 15 new · 5 edited · 2 deleted |
| **Depends on** | [Scorecard statistics](../03-scorecard-statistics/spec.md), [Duel rules](../06-duel-rules/spec.md), [Re-score](../04-rescore/spec.md) |

## Today → Proposed

**Today.** One long page shows the tiles, the win-rate matrix, the standings, a mean-only latency chart, a six-column scoreboard and a grid of verdict labels. No view shows an answer, the reference or the passages, and nothing compares the categories.

**Proposed.** The tiles stay above the tabs. Each tab answers one question:

- **Overview:** who wins?
- **Scoreboard:** on which metric?
- **Latency:** how fast, mean and tail, per stage?
- **Categories:** where does each contender win or lose?
- **Questions:** what did each contender answer, and why did it get that score?

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts` | `EDIT` | `+10 −0` | `view`, `metric`, `question` and `contender` search params. |
| `apps/web-frontend-ui/src/features/experiments/model/result-views.ts` | `NEW` | `+24` | The tab ids, labels and icons, and `isResultView`. |
| `apps/web-frontend-ui/src/features/experiments/model/scoreboard-columns.ts` | `NEW` | `+70` | The metric groups and columns, each with its direction (higher or lower is better), format and best value. |
| `apps/web-frontend-ui/src/features/experiments/model/latency-statistics.ts` | `NEW` | `+64` | Rows of mean, p50, p90 and p99 for the total and for each component. |
| `apps/web-frontend-ui/src/features/experiments/model/category-comparison.ts` | `NEW` | `+72` | The metric matrix per category, and the win rate per category from `duel` on filtered cases. |
| `apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts` | `NEW` | `+90` | The verdict dots of the list, and the judge, metric, passage and stage rows of the selected run. |
| `…/model/{scoreboard-columns,latency-statistics,category-comparison,question-inspector}.test.ts` | `NEW` | `~+220` | One test file next to each new model file (rule 12). |
| `apps/web-frontend-ui/src/features/experiments/ui/ResultTabs.tsx` | `NEW` | `~+50` | Radix `Tabs` with `view-tabs view-tabs-line`. |
| `apps/web-frontend-ui/src/features/experiments/ui/OverviewView.tsx` | `NEW` | `~+120` | The win-rate matrix, the standings and the judge record, moved from `ExperimentDetail`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ScoreboardView.tsx` | `NEW` | `~+150` | The grouped scoreboard. It replaces `ScorecardTable.tsx`. |
| `apps/web-frontend-ui/src/features/experiments/ui/LatencyView.tsx` | `NEW` | `~+110` | The stage chart and the percentile table. |
| `apps/web-frontend-ui/src/features/experiments/ui/CategoriesView.tsx` | `NEW` | `~+120` | The metric `Select`, the metric matrix and the win-rate matrix. |
| `apps/web-frontend-ui/src/features/experiments/ui/QuestionsView.tsx` | `NEW` | `~+200` | The question list and the inspector. It replaces `CaseVerdictTable.tsx`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ScorecardTable.tsx` | `DELETE` | `~−166` | Replaced by `ScoreboardView`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `~+60 −300` | Keeps the header and the tiles. Renders `ResultTabs` and the active view. |
| `apps/web-frontend-ui/src/features/experiments/ui/CaseVerdictTable.tsx` | `DELETE` | `~−113` | Replaced by `QuestionsView`. |
| `apps/web-frontend-ui/src/features/experiments/ui/StageLatencyChart.tsx` | `EDIT` | `~+12 −8` | Reads the stage means from `scorecard.stage_latency`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentComparisonView.tsx` | `EDIT` | `~+10 −0` | A notice `Alert` when `judge_changed` is true. |
| `apps/web-frontend-ui/src/shared/styles/sections/experiments.css` | `EDIT` | `~+60 −0` | The inspector layout, the verdict dots and the answer block. |

## What the user sees

```text
[⚗] Nightly sweep                                      (Compare) (↻ Re-score)
┌Champion┐ ┌Closest rivalry┐ ┌Decided by quality┐ ┌Answers scored┐
 Overview   Scoreboard   Latency   Categories   Questions
 ──────────────────────────────────────────────────────────────────────────
 Questions tab
┌Questions (40) ─────────────┐ ┌Inspector ───────────────────────────────────┐
│ ● ● ○  What is the refund   │ │ What is the refund window for annual plans? │
│ ● ○ ○  Who approves leave…  │ │ Expected: 30 days, prorated after month 1.  │
│▌● ● ●  Which region hosts…  │ │ (1 Hybrid) (2 Rerank) (3 Agentic)  ← segmented│
│ ○ ○ ○  multi_hop ────────── │ │ Answer                                      │
│ ● ● ○  How do the two SLAs… │ │ "Annual plans can be refunded within 30…"   │
│                             │ │ Judge   correct .91  complete .64  faithful .88  relevant .97 │
│                             │ │ Metrics ROUGE-L .52 · hit@4 1 · prec@4 .50 · MRR 1 … (reason on hover) │
│                             │ │ ▸ 4 passages      ▸ Latency 1.8 s by stage   │
└─────────────────────────────┘ └─────────────────────────────────────────────┘
● correct  ○ wrong  ◌ not judged   The selected row has the Graphite fill.

 Latency tab
                 mean    p50    p90    p99      ← total, then one row per component
 1 Hybrid       1.4 s  1.2 s  2.6 s  4.1 s
   answer_generation  0.9 s  0.8 s  1.7 s  2.9 s
```

## Steps

### Unit 10 — `refactor(experiments): split the result screen into tabs`

- [x] **1. Add the search params.** Add `view` (a `ResultView` enum), `metric`, `question` and `contender`, each with `.optional().catch(undefined)`. The default view is `overview`.
    - *Done when* `/experiments/x?view=nonsense` opens the Overview tab.
- [x] **2. Add `ResultTabs`.** Use Radix `Tabs` with the `view-tabs view-tabs-line` classes, as `TestsetSourceTabs.tsx` does. Each tab has its icon from `result-views.ts`.
    - *Done when* a tab click changes `?view=` with `replace: true`, and Back leaves the screen.
- [x] **3. Move the current panels into `OverviewView`.** Move the matrix, the standings and the duel drawer. Keep the tiles above the tabs. Show the judge record (model, prompt version, judged answers, cost) as one line under the standings.
    - *Done when* the Overview tab shows the same panels as the old page.
- [x] **4. Show a judge change in the comparison view.** If `judge_changed` is true, show `Alert tone="notice"`: "These experiments used a different judge. Their judge scores are not comparable."
    - *Done when* a comparison of two experiments with different prompt versions shows the notice.

### Unit 11 — `feat(experiments): show the full scoreboard and latency percentiles`

- [x] **5. Write `scoreboard-columns.ts`.** Group the columns:
    - **Judge:** correctness, completeness, faithfulness, relevance.
    - **Answer:** ROUGE-L, token recall, sentence support.
    - **Retrieval:** hit@k, precision@k, source recall, MRR, nDCG.
    - **Grounding:** passed checks, unsupported figures, hallucinated fraction.
    - **Cost:** latency mean, latency p90, tokens, cost per answer.

    Each column states whether higher is better.
    - *Done when* `bestContenderOf(column, scorecards)` picks the lowest latency and the highest correctness.
- [x] **6. Write `ScoreboardView`.** Use `Table variant="scoreboard"` with a group header row. Each cell shows a `Meter` for [0, 1] metrics and a mono value. The tooltip shows the CI and "scored / total". The best cell is violet. A column with no value in every scorecard is hidden.
    - *Done when* an old experiment shows only its old columns, and a re-scored one shows all of them.
- [x] **7. Write `latency-statistics.ts` and `LatencyView`.** The chart stays on top and sums the means of the components in each stage group. A `Table` under it shows mean, p50, p90 and p99, with one total row per contender and a `Collapsible` with one row per component.
    - *Done when* the total p90 of a contender equals `scorecard.metrics.latency_ms.percentile_90`.

### Unit 12 — `feat(experiments): compare contenders per category`

- [x] **8. Write `category-comparison.ts`.** `categoryMatrix(experiment, metric)` returns rows per category and cells per contender from `scorecard.by_category`. `categoryWinRates(experiment, tieBreak, rule)` gives each contender its average win rate per category. It calls `duel` on the cases of that category only.
    - *Done when* a category with no scored answer for a contender gives a `null` cell.
- [x] **9. Write `CategoriesView`.** At the top, a `Select` picks the metric (default `correctness_probability`) and stores it in `?metric=`. Show two `Panel`s: the metric matrix and the win-rate matrix, both `Table variant="matrix"`, with category labels from `categoryLabel`.
    - *Done when* an experiment with no categories shows an `EmptyState`: "This testset has no categories".

### Unit 13 — `feat(experiments): inspect each question and answer`

- [x] **10. Write `question-inspector.ts`.** `questionRows(experiment, rule)` gives each case its category and one verdict per contender (`correct`, `wrong`, `not_judged`, `failed`). `inspectedRun(caseResult, contenderId)` gives the answer, the judge rows, the metric rows with their reasons, the passages and the stage times.
    - *Done when* a run with a judge error gives `not_judged` and the error text.
- [x] **11. Write `QuestionsView`.** Show two `Panel`s.
    - **Left (span 5):** a capped list of questions with verdict dots. The selected row uses the Graphite fill and lives in `?question=`.
    - **Right (span 7):** the question, the expected answer and the expected sources, a segmented control of contenders in `?contender=`, the answer text, the judge rows, the metric rows (each with its reason as a tooltip), a `Collapsible` of passages, and the stage times.
    - *Done when* a click on a question and on a contender shows that answer, and the URL can be shared.
- [x] **12. Remove the replaced components.** Delete `ScorecardTable.tsx` and `CaseVerdictTable.tsx`. Remove their exports from `features/experiments/index.ts`.
    - *Done when* `pnpm --filter web-frontend-ui build` and `pnpm --filter web-frontend-ui check` pass.

> [!WARNING]
> Render the answer and the passages as plain text, never as HTML. They are model output.

## UI checks (CLAUDE.md)

| Check | Result |
|---|---|
| **Earned containers** | `Panel` (data canvas) on Overview, Scoreboard, Latency and Categories. On Questions, the list `Panel` and the inspector `Panel` are data canvases. Inside the inspector, the parts are unframed rows with headings and hairlines. The selected question row is the current selection (fill only). The contender segmented control is a control. No frame holds another frame. |
| **Button ladder** | Re-score is `secondary` (module 04). The tab triggers are tabs, not buttons. The segmented control is a control. The passages `Collapsible` trigger is a `text` button with the `ChevronDown` icon. No new `primary` button. |
| **Navigation levels** | The screen stays level 2 (a child route of Experiments with its `BackLink`). The tabs are search params of the screen, not new levels. The duel drawer stays the one level 3 overlay and opens only from the Overview matrix. |
| **Lists of records** | The question list is a comparison list of cases, not a list of records with actions. It uses `Table` with `table-scroll-capped`, as the testset case grid does. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts
@@ -1,10 +1,20 @@
 import { z } from "zod";
+import { RESULT_VIEW_IDS } from "./result-views";
 
 // The pair a duel drawer shows: the row contender, then the column contender.
 const DUEL_SEPARATOR = "~";
 
 export const experimentDetailSearchSchema = z.object({
 	baseline: z.string().optional(),
 	tie: z.enum(["latency", "cost"]).optional().catch(undefined),
 	duel: z.string().min(1).optional().catch(undefined),
+	view: z.enum(RESULT_VIEW_IDS).optional().catch(undefined),
+	metric: z.string().min(1).optional().catch(undefined),
+	question: z.string().min(1).optional().catch(undefined),
+	contender: z.string().min(1).optional().catch(undefined),
 });
```

### `apps/web-frontend-ui/src/features/experiments/model/result-views.ts` (new)

```ts
export const RESULT_VIEW_IDS = ["overview", "scoreboard", "latency", "categories", "questions"] as const;
export type ResultView = (typeof RESULT_VIEW_IDS)[number];

export const RESULT_VIEWS: readonly { id: ResultView; label: string; icon: LucideIcon }[] = [
	{ id: "overview", label: "Overview", icon: Trophy },
	{ id: "scoreboard", label: "Scoreboard", icon: Target },
	{ id: "latency", label: "Latency", icon: Clock },
	{ id: "categories", label: "Categories", icon: LayoutGrid },
	{ id: "questions", label: "Questions", icon: FileText },
];
```

### `apps/web-frontend-ui/src/features/experiments/model/latency-statistics.ts` (new)

```ts
export interface LatencyStatisticsRow {
	contenderId: string;
	component: LatencyStage | "total";
	mean: number;
	percentile50: number | null;
	percentile90: number | null;
	percentile99: number | null;
	sampleCount: number;
}

export function latencyStatistics(scorecard: StrategyScorecard): LatencyStatisticsRow[] {
	const total = scorecard.metrics.latency_ms;
	const componentRows = Object.entries(scorecard.stage_latency ?? {})
		.map(([component, summary]) => rowOf(scorecard.contender_id, component, summary))
		.sort((first, second) => second.mean - first.mean);
	return total ? [rowOf(scorecard.contender_id, "total", total), ...componentRows] : componentRows;
}
```

### `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
+++ b/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
@@ -421,96 +421,22 @@ export function ExperimentDetail(
-			<PanelGrid label="Results">
-				{isTournament && (
-					<Panel icon={Grid3x3} title="Win rate, row against column" span={7} …>
-						<WinRateMatrix … />
-					</Panel>
-				)}
-				… standings, latency, scoreboard, every question …
-			</PanelGrid>
-			<DuelDrawer … />
+			<ResultTabs
+				view={search.view ?? "overview"}
+				onViewChange={(view) => updateSearch({ view })}
+			>
+				{view === "overview" && (
+					<OverviewView experiment={experiment} tieBreak={tieBreak} rule={rule} search={search} onSearch={updateSearch} />
+				)}
+				{view === "scoreboard" && <ScoreboardView experiment={experiment} numbers={numbers} />}
+				{view === "latency" && <LatencyView experiment={experiment} numbers={numbers} />}
+				{view === "categories" && (
+					<CategoriesView experiment={experiment} tieBreak={tieBreak} rule={rule} metric={search.metric} onSearch={updateSearch} />
+				)}
+				{view === "questions" && (
+					<QuestionsView experiment={experiment} rule={rule} questionId={search.question} contenderId={search.contender} onSearch={updateSearch} />
+				)}
+			</ResultTabs>
```

> [!DECISION]
> The Scoreboard, Latency and Categories tabs read the backend scorecards only. The Overview and the win-rate matrix per category compute from the runs, because the duel rule lives in the frontend (module 06).

> [!WARNING]
> Do not show a `Meter` for metrics outside [0, 1]: counts, `question_context_similarity`, latency, tokens and cost. Show the mono value only, so the bar never implies a scale that does not exist.

## Contracts

```ts
export type ResultView = "overview" | "scoreboard" | "latency" | "categories" | "questions";
export type QuestionVerdict = "correct" | "wrong" | "not_judged" | "failed";

export interface QuestionRow {
	caseId: string;
	question: string;
	category: string | null;
	verdicts: Record<string, QuestionVerdict>; // by contender_id
}
```
