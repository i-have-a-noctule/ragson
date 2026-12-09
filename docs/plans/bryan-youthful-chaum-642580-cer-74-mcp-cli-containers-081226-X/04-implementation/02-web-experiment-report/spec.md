# Web experiment report

| | |
|---|---|
| **What changes** | The experiment result screen reads the verdict, standings, win rates, category win rates, frontier and progress from the server report. |
| **Who notices** | Nobody sees a difference. The browser does less work on large experiments. |
| **Files** | 2 new · 12 edited · 3 deleted |
| **Depends on** | [Experiment report API](../01-experiment-report-api/spec.md) |

## Today → Proposed

**Today.** `ExperimentDetail`, `OverviewView`, `TournamentPanels`, `DuelDrawer`, `PriceOfQualityPanel` and `CategoriesView` compute every figure from the raw runs. A change of `?tie=` computes them again in the browser.

**Proposed.** Two new queries read `/experiments/{id}/report?tie_break=` and `/experiments/{id}/duel`. The panels render the report. The raw experiment still feeds the Questions tab, the Scoreboard and the answer drawers.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts` | `EDIT` | `+42 −0` | Keys and `queryOptions` for the report and the duel. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-types.ts` | `EDIT` | `~+12` | Aliases: `ExperimentReport`, `DuelReport`, `ContenderOutcome`, `Standing`, `RivalrySummary`, `QualityFrontier`, `TieBreak`, `PriceAxis`, `ScoringRule`. |
| `apps/web-frontend-ui/src/features/experiments/model/report-contenders.ts` | `NEW` | `~+40` | `contenderById` and `rowsWithContenders`: join report ids to `Contender` objects for labels. |
| `apps/web-frontend-ui/src/features/experiments/model/run-quality.ts` | `NEW` | `~+35` | `qualityOf`, `isRightAnswer`, `scoringRuleOf`, moved from `tournament.ts`. The Questions grid marks each run with them. |
| `apps/web-frontend-ui/src/features/experiments/model/tournament.ts` | `DELETE` | `~−281` | Logic moves to the server. `TIE_BREAKS`, `contenderLabel` and `contenderLabelOf` move to `contender-labels.ts`. |
| `apps/web-frontend-ui/src/features/experiments/model/quality-frontier.ts` | `DELETE` | `~−102` | Logic moves to the server. `PRICE_AXES`, `niceStep` and `ticksOf` move to `price-chart.ts`. |
| `apps/web-frontend-ui/src/features/experiments/model/category-comparison.ts` | `EDIT` | `~+10 −30` | `categoryWinRates` reads `report.category_win_rates`. |
| `apps/web-frontend-ui/src/features/experiments/model/verdict.ts` | `EDIT` | `~+15 −150` | Keeps only the formatters and `verdictText`, typed on the report `Verdict`. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-status.ts` | `EDIT` | `~−12` | `experimentProgress` goes; `report.progress` replaces it. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `~+20 −25` | Reads `useQuery(experimentReportQueryOptions(id, tie))`, passes the report down, and shows the report loader and error. |
| `apps/web-frontend-ui/src/features/experiments/ui/OverviewView.tsx` | `EDIT` | `~+8 −15` | Takes `report` instead of computing `verdictOf` and `standings`. |
| `apps/web-frontend-ui/src/features/experiments/ui/VerdictPanel.tsx` | `EDIT` | `~+6 −6` | Reads report rows and joins contenders through `report-contenders.ts`. |
| `apps/web-frontend-ui/src/features/experiments/ui/TournamentPanels.tsx` | `EDIT` | `~+10 −15` | The win-rate matrix reads `report.rivalries`. |
| `apps/web-frontend-ui/src/features/experiments/ui/DuelDrawer.tsx` | `EDIT` | `~+15 −10` | Reads `useQuery(experimentDuelQueryOptions(...))`, and joins case ids to the runs of the raw experiment. |
| `apps/web-frontend-ui/src/features/experiments/ui/PriceOfQualityPanel.tsx` | `EDIT` | `~+10 −20` | Draws `report.frontiers[axis]`. |
| `apps/web-frontend-ui/src/features/experiments/ui/CategoriesView.tsx` | `EDIT` | `~+4 −6` | Passes the report to `categoryWinRates`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentOverviewPanels.tsx` | `EDIT` | `~+3 −3` | Reads `report.progress`. |
| `apps/web-frontend-ui/src/features/experiments/model/*.test.ts` | `DELETE` | `~−120` | `tournament.test.ts`, `quality-frontier.test.ts`, the verdict cases in `verdict.test.ts`: the server tests replace them. |

The import sites of `contenderLabel` (`ScoreboardView`, `QuestionsView`, `CompareAnswersDrawer`, `LatencyView`) change only their import path.

## What the user sees

```text
BEFORE                                   AFTER
┌─ Overview ───────────────────────┐     ┌─ Overview ───────────────────────┐
│ Verdict, price of quality,       │     │ Same panels, same numbers.       │
│ win rates: computed in browser   │     │ One brand loader while the       │
│ from 1-5 MB of runs              │     │ report loads; Try again on error │
└──────────────────────────────────┘     └──────────────────────────────────┘
```

## Steps

### Unit 3 — `refactor(web): read experiment results from the report endpoint`

- [ ] **10. Add the report and duel queries.** Add keys under `experimentKeys` and two `queryOptions`. Poll the report with `pollUntilTerminal(report.status)`, the same as the detail.
    - *Done when* `tsc --noEmit` passes.
- [ ] **11. Add the type aliases and the contender join.** Alias the generated wire types in `experiment-types.ts`. Write `report-contenders.ts` with a test beside it.
    - *Done when* `pnpm test` passes.
- [ ] **12. Move the per-run rules and labels.** Create `run-quality.ts`, `contender-labels.ts` and `price-chart.ts` with the functions the UI still needs. Update their import sites.
    - *Done when* no file imports `qualityFrontier`, `standings`, `rivalries` or `duel`.
- [ ] **13. Switch the panels to the report.** Edit `ExperimentDetail`, `OverviewView`, `VerdictPanel`, `TournamentPanels`, `PriceOfQualityPanel`, `CategoriesView` and `ExperimentOverviewPanels`.
    - *Done when* the Overview, Latency and Categories tabs of a finished experiment show the same figures as on `develop`.
- [ ] **14. Switch the duel drawer.** `DuelDrawer` reads the duel query. It finds the answers of each case in the raw experiment by `case_id` and `contender_id`.
    - *Done when* a win-rate cell opens the drawer with the same case list as before.

> [!WARNING]
> Keep the loader and the error inside each panel. A report error must not replace the whole screen, because the Questions tab still works from the raw experiment.

### Unit 4 — `refactor(web): remove the client-side tournament logic`

- [ ] **15. Delete the ported logic and its tests.** Delete `tournament.ts`, `quality-frontier.ts`, their tests, and the dead parts of `verdict.ts` and `experiment-status.ts`.
    - *Done when* `pnpm check`, `pnpm test` and `pnpm build` pass.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts
+++ b/apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts
@@ -17,4 +17,22 @@ export const experimentKeys = {
 			experimentId,
 			baselineExperimentId,
 		] as const,
+	report: (experimentId: string, tieBreak: TieBreak) =>
+		[...experimentKeys.all, "report", experimentId, tieBreak] as const,
+	duel: (
+		experimentId: string,
+		firstContenderId: string,
+		secondContenderId: string,
+		tieBreak: TieBreak,
+	) =>
+		[
+			...experimentKeys.all,
+			"duel",
+			experimentId,
+			firstContenderId,
+			secondContenderId,
+			tieBreak,
+		] as const,
 };
+
+export type TieBreak = "latency" | "cost";
@@ -61,3 +79,27 @@ export const experimentComparisonQueryOptions = (
 				}),
 			),
 	});
+
+export const experimentReportQueryOptions = (
+	experimentId: string,
+	tieBreak: TieBreak,
+) =>
+	queryOptions({
+		queryKey: experimentKeys.report(experimentId, tieBreak),
+		queryFn: async () =>
+			dataOf(
+				await api.GET("/experiments/{experiment_id}/report", {
+					params: {
+						path: { experiment_id: experimentId },
+						query: { tie_break: tieBreak },
+					},
+				}),
+			),
+		refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
+	});
+
+export const experimentDuelQueryOptions = (
+	experimentId: string,
+	pair: { first: string; second: string },
+	tieBreak: TieBreak,
+) => queryOptions({ ... });
```

> [!DECISION]
> `TieBreak` comes from the generated schema in `experiment-types.ts`. The local type above only shows the key shape. Rule 7 of `project-architecture.md` forbids hand-written wire types.

### `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
+++ b/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
@@ -78,9 +78,8 @@ function TournamentSummary(
 	const { contenders, cases } = experiment;
 	const isTournament = contenders.length > 1;
-	const progress = experimentProgress(experiment);
-	const ranking = standings(contenders, cases, tieBreak, rule);
-	const pairs = rivalries(contenders, cases, tieBreak, rule);
+	const { progress, standings: ranking, rivalries: pairs } = report;
 	const champion = ranking[0]?.played ? ranking[0] : null;
-	const closest = closestRivalry(pairs);
-	const decidedByAnswer = shareDecidedByAnswer(pairs);
+	const closest = report.closest_rivalry;
+	const decidedByAnswer = report.share_decided_by_answer;
+	const championContender = champion ? contenderOf(champion.contender_id) : null;
 	return (
```

### `apps/web-frontend-ui/src/features/experiments/model/report-contenders.ts` (new)

```ts
export function contenderById(contenders: readonly Contender[]) {
	return new Map(contenders.map((contender) => [contender.contender_id, contender]));
}

export function rowsWithContenders<Row extends { contender_id: string }>(
	rows: readonly Row[],
	contenders: readonly Contender[],
): (Row & { contender: Contender })[] {
	const byId = contenderById(contenders);
	return rows.flatMap((row) => {
		const contender = byId.get(row.contender_id);
		return contender ? [{ ...row, contender }] : [];
	});
}
```
