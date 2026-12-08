# Duel rules

| | |
|---|---|
| **What changes** | A duel compares the judge correctness score first, with a margin of 0.10. A case that the judge could not score is "not judged", and the rule never changes. |
| **Who notices** | The person who reads the win-rate matrix and the standings. |
| **Files** | 0 new · 5 edited · 0 deleted |
| **Depends on** | Nothing (reads fields that already exist) |

## Today → Proposed

**Today.** A case is "right" when correctness ≥ 0.5. When the judge has no value, the case is "right" when the gates passed. When both answers are right, or both are wrong, the latency or the cost decides, so a fast wrong answer beats a slow wrong one.

**Proposed.** When the experiment has a judge, the higher correctness wins if the gap is 0.10 or more. A smaller gap goes to the tie-break. A run with no correctness is "not judged" and leaves the duel. A failed pipeline run counts as correctness 0. An experiment with no judge uses the gates for every case.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/experiments/model/tournament.ts` | `EDIT` | `+46 −20` | `ScoringRule`, `qualityOf`, the new `decideCase`, and `notJudged` on `Duel`. |
| `apps/web-frontend-ui/src/features/experiments/model/tournament.test.ts` | `EDIT` | `~+60 −10` | The margin, the not-judged case, a failed run and the gates rule. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `~+6 −4` | Passes `scoringRuleOf(experiment)` to `duel`, `standings` and `rivalries`. |
| `apps/web-frontend-ui/src/features/experiments/ui/DuelDrawer.tsx` | `EDIT` | `~+18 −2` | A fourth section, "Not judged", with the error of the judge. A "quality" reason tag shows the two scores. |
| `apps/web-frontend-ui/src/features/experiments/ui/TournamentPanels.tsx` | `EDIT` | `~+4 −1` | The matrix cell title gives the count of not-judged cases. |

## Steps

### Unit 9 — `fix(experiments): decide duels on the correctness score with a margin`

- [x] **1. Add the scoring rule.** Add `ScoringRule = "judge" | "gates"` and `scoringRuleOf(experiment)`. The rule is `judge` when `correctness_judge_configured` is true.
    - *Done when* an experiment with no judge gives `"gates"`.
- [x] **2. Add `qualityOf`.**
    - A `failed` run gives 0.
    - A `done` run under `judge` gives its correctness, or `null` when there is none.
    - A `done` run under `gates` gives 1 when `passed`, else 0.
    - *Done when* a done run with a judge error gives `null`.
- [x] **3. Rewrite `decideCase`.** If a quality is `null`, return `not_judged`. If the gap is `QUALITY_MARGIN` or more, the higher quality wins with the reason `answer`. Otherwise use the tie-break.
    - *Done when* 0.92 against 0.85 goes to the tie-break, and 0.92 against 0.80 is a win by `answer`.
- [x] **4. Leave not-judged cases out of the win rate.** `Duel` gets `notJudged: CaseOutcome[]`. `winRate` counts only the judged shared cases.
    - *Done when* a pair with 4 judged cases and 1 not-judged case has a denominator of 4.
- [x] **5. Show not-judged cases.** `DuelDrawer` adds a "Not judged" `Section` that shows the `metric_errors.correctness_probability` text. The matrix cell title says "N not judged".
    - *Done when* the drawer lists a case whose judge failed, with the error.

> [!WARNING]
> Keep `isRightAnswer` and `CORRECTNESS_THRESHOLD` for the verdict labels ("correct (82%)"). The duel no longer uses them.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/model/tournament.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/tournament.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/tournament.ts
@@ -17,3 +17,24 @@
 const CORRECTNESS_THRESHOLD = 0.5;
+// Two judge scores closer than this are equal on quality, so latency or cost decides.
+export const QUALITY_MARGIN = 0.1;
 const EVEN_LATENCY_MS = 1;
 const EVEN_COST_USD = 1e-7;
+
+/** What a run's quality is read from: the judge score, or the gates when the experiment has no judge. */
+export type ScoringRule = "judge" | "gates";
+
+export const scoringRuleOf = (experiment: Experiment): ScoringRule =>
+	experiment.correctness_judge_configured ? "judge" : "gates";
+
+export function qualityOf(run: StrategyRun, rule: ScoringRule): number | null {
+	if (run.status === "failed") return 0;
+	const evaluation = run.evaluation;
+	if (run.status !== "done" || !evaluation) return null;
+	if (rule === "gates") return evaluation.passed ? 1 : 0;
+	return evaluation.reference_metrics?.correctness_probability ?? null;
+}
@@ -41,1 +62,1 @@
-export type CaseReason = "answer" | TieBreak | "even";
+export type CaseReason = "answer" | TieBreak | "even" | "not_judged";
@@ -48,1 +69,1 @@ export interface CaseOutcome {
-	winner: "first" | "second" | "even";
+	winner: "first" | "second" | "even" | "not_judged";
@@ -52,19 +73,27 @@
 function decideCase(
 	first: StrategyRun,
 	second: StrategyRun,
 	tieBreak: TieBreak,
+	rule: ScoringRule,
 ): Pick<CaseOutcome, "winner" | "reason"> {
-	const isFirstRight = isRightAnswer(first);
-	if (isFirstRight !== isRightAnswer(second))
-		return { winner: isFirstRight ? "first" : "second", reason: "answer" };
+	const firstQuality = qualityOf(first, rule);
+	const secondQuality = qualityOf(second, rule);
+	if (firstQuality === null || secondQuality === null)
+		return { winner: "not_judged", reason: "not_judged" };
+	if (Math.abs(firstQuality - secondQuality) >= QUALITY_MARGIN)
+		return {
+			winner: firstQuality > secondQuality ? "first" : "second",
+			reason: "answer",
+		};
 	const firstValue = tieValueOf(first, tieBreak);
```

> [!DECISION]
> A failed pipeline run scores 0, not "not judged". The contender broke, so the opponent wins. Only a judge failure on a finished answer leaves the duel.

> [!DECISION]
> The duel rule stays in the frontend. The backend keeps the scorecards, and the tournament reads the same stored scores. A backend copy would be a second rule to keep in sync.

## Contracts

```ts
export const QUALITY_MARGIN = 0.1;
export type ScoringRule = "judge" | "gates";
export function scoringRuleOf(experiment: Experiment): ScoringRule;
export function qualityOf(run: StrategyRun, rule: ScoringRule): number | null;
export function duel(cases, firstId, secondId, tieBreak, rule: ScoringRule): Duel; // Duel gains notJudged: CaseOutcome[]
export function standings(experiment, tieBreak, rule: ScoringRule): Standing[];
```
