# Metric scenes

| | |
|---|---|
| **What changes** | Four animated SVG scenes explain the core metrics step by step. |
| **Who notices** | Users who open a metric explainer. |
| **Files** | 5 new · 0 edited · 0 deleted |
| **Depends on** | [Shared explainer engine](../01-shared-explainer-engine/spec.md), [Metric explainer content](../02-metric-explainer-content/spec.md) |

## Today → Proposed

**Today.** No metric has a diagram.

**Proposed.** One scene per family of metrics. A variant argument picks the metric, so the five retrieval metrics share one drawing of the same ranked list.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `src/features/experiments/ui/metric-scene-retrieval.ts` | `NEW` | `~+220` | `retrievalScene(variant)`: the ranked list and the count for one retrieval metric. |
| `src/features/experiments/ui/metric-scene-judge.ts` | `NEW` | `~+170` | `judgeScene(criterion)`: the answer, the judge model and its probability. |
| `src/features/experiments/ui/metric-scene-rouge.ts` | `NEW` | `~+180` | `rougeScene()`: two word rows, the shared sequence, then precision, recall and F1. |
| `src/features/experiments/ui/metric-scene-winner.ts` | `NEW` | `~+200` | `winnerScene()`: two contenders, the margin, the tie-break and the win rate. |
| `src/features/experiments/ui/metric-scenes.ts` | `NEW` | `~+40` | `metricSceneOf(topic)`: an `ExplainerSceneEntry` or `null`. |

## What the user sees

```text
RETRIEVAL · Precision@k (step 3 of 4)
 rank  source                         expected?
  1    policies/travel.md             ·
  2    handbook/expenses.md           ✓  ← teal
  3    faq/parking.md                 ·
  4    handbook/per-diem.md           ✓  ← teal
  5    news/2024-offsite.md           ·
                     ─────────────────────────
 2 useful of 5 sent  →  Precision@k = 0.40
```

## Steps

### Unit 3 — `feat(experiments): animate the retrieval metrics`

- [ ] **9. Draw the ranked list.** Use the sample sources and the `box`, `label` and `pill` primitives. Mark expected rows in teal.
    - *Done when* the list renders in the player.
- [ ] **10. Add one step sequence per retrieval variant.** Hit@k lights the first match. Precision@k counts over the five rows. Source recall counts over the three expected sources. MRR moves to the first match and divides 1 by its rank. nDCG adds a discount label on each match, then divides by the ideal order.
    - *Done when* each variant ends on the sample value from module 2.
- [ ] **11. Register the scene entries.** `metricSceneOf` maps each retrieval topic to its variant.
    - *Done when* the five topics return a scene.

### Unit 4 — `feat(experiments): animate the judge, rouge-l and the winner pick`

- [ ] **12. Draw the judge scene.** Show the question, the answer, the expected answer or the passages, the judge node and a probability bar.
    - *Done when* each of the four criteria ends on its own question text.
- [ ] **13. Draw the ROUGE-L scene.** Show two word rows, link the shared sequence, then show precision, recall and F1.
    - *Done when* the scene ends on the sample triple from module 2.
- [ ] **14. Draw the winner scene.** Show one case with a big gap, one case with a small gap that goes to the tie-break, then the win rate bar with the even band.
    - *Done when* the scene reads `QUALITY_MARGIN` and `EVEN_WIN_RATE_BAND`, not literals.
- [ ] **15. Register the remaining scenes.** Map the four judge topics, `rouge_l_f1` and `"winner"`.
    - *Done when* every topic with `scene !== null` returns a scene.

> [!WARNING]
> Use teal for retrieved passages only and coral for failures only. A wrong answer or a lost case is neutral (DESIGN.md section 8, rule 10).

## Changes

### `src/features/experiments/ui/metric-scenes.ts` (new)

Pseudocode:

1. Import the four scene builders.
2. `metricSceneOf(topic)`:
    1. Read `METRIC_EXPLAINERS[topic].scene`.
    2. If `null`, return `null`.
    3. If `"retrieval"`, return `{ scene: retrievalScene(topic), approach: "Ranked list" }`.
    4. If `"judge"`, return `{ scene: judgeScene(topic), approach: "Judge model" }`.
    5. If `"rouge"`, return `{ scene: rougeScene(), approach: "Word overlap" }`.
    6. If `"winner"`, return `{ scene: winnerScene(), approach: "Duel" }`.
3. Export `METRIC_LEGEND`: question and model calls (violet), retrieved passages (teal), the answer (live wire), the score (paper white).

### `src/features/experiments/ui/metric-scene-retrieval.ts` (new)

Pseudocode:

1. `retrievalScene(variant): ExplainerScene` returns `(root, timeline) => { … }`.
2. Draw the question card and the five rows once.
3. `timeline.step(0, "The search sends five sources", …)`.
4. `timeline.step(t1, "Three sources were needed", …)`: show the expected marks.
5. Branch on `variant` for the counting steps. Read every number from `metric-explainer-sample.ts`.
6. Last step: show the formula line of `METRIC_EXPLAINERS[variant].formula` and the value.
7. `timeline.seal()`.

> [!DECISION]
> One scene with variants, not one file per metric. The user sees the same list five times, so the difference between the metrics is the only thing that changes.
