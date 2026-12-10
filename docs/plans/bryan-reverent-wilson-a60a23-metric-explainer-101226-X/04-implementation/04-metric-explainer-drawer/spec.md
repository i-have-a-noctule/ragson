# Metric explainer drawer

| | |
|---|---|
| **What changes** | The experiment result screen opens a wide drawer that explains one metric or the winner pick. |
| **Who notices** | Every user who reads an experiment result. |
| **Files** | 2 new · 6 edited · 0 deleted |
| **Depends on** | [Metric explainer content](../02-metric-explainer-content/spec.md), [Metric scenes](../03-metric-scenes/spec.md) |

## Today → Proposed

**Today.** A Scoreboard header shows a native tooltip with one sentence. The verdict and the Head to head panel have no explanation.

**Proposed.** An info button on each Scoreboard header and on the Categories metric opens the drawer at that metric. Text buttons open it at the first metric or at "How we pick a winner".

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `src/features/experiments/ui/MetricExplainer.tsx` | `NEW` | `~+140` | The body: topic `Select`, player or formula, how it works, example, "Good for", "Watch out for". |
| `src/features/experiments/ui/MetricExplainerDrawer.tsx` | `NEW` | `~+60` | Wraps `MetricExplainer` in a wide `SideDrawer`. |
| `src/features/experiments/model/experiment-detail-search.ts` | `EDIT` | `~+2` | Add `explain`. |
| `src/features/experiments/ui/ExperimentDetailPage.tsx` | `EDIT` | `~+14` | Render the drawer as a sibling. Pass `onExplain` down. |
| `src/features/experiments/ui/ScoreboardView.tsx` | `EDIT` | `~+18 −2` | Info `IconButton` per header. "How metrics work" text button. |
| `src/features/experiments/ui/CategoriesView.tsx` | `EDIT` | `~+8` | Info `IconButton` beside the metric `Select`. |
| `src/features/experiments/ui/VerdictPanel.tsx` | `EDIT` | `~+8` | "How we pick a winner" text button. |
| `src/features/experiments/ui/TournamentPanels.tsx` | `EDIT` | `~+8` | Info `IconButton` in the Head to head heading. |

## What the user sees

```text
BEFORE                                  AFTER
Scoreboard                              Scoreboard          ▶ How metrics work
 Correct  Complete  nDCG                 Correct ⓘ  Complete ⓘ  nDCG ⓘ
 (hover: one sentence)                   ⓘ opens the drawer ─────────────┐
                                        ┌ Metric explainer ─────────────────┐
                                        │ [nDCG ▾]           Needs a test set│
                                        │ ▸ animated ranked list (player)    │
                                        │ How it works · Formula · Example   │
                                        │ Good for        Watch out for      │
                                        │ Browse every metric →     [Close]  │
                                        └────────────────────────────────────┘
```

## Steps

### Unit 5 — `feat(experiments): open the metric explainer from the result views`

- [ ] **16. Add the `explain` search param.** Keep it a string; `explainedTopicOf` resolves it.
    - *Done when* `?explain=precision_at_k` survives a reload.
- [ ] **17. Build `MetricExplainer`.** Show the topic `Select`, grouped by `EXPLAINED_TOPIC_ORDER`. If the topic has a scene, show `ExplainerPlayer` with `METRIC_LEGEND`. Else show the formula line and the example.
    - *Done when* every topic renders without an empty section.
- [ ] **18. Build `MetricExplainerDrawer`.** Use `SideDrawer` with `isWide`. Put a `quiet` Close in `.drawer-actions`.
    - *Done when* Escape and Close remove `explain` from the URL.
- [ ] **19. Add the entry points.** Use an `IconButton` with `Info` on headers and headings. Use a `text` button with `Play` for "How metrics work" and "How we pick a winner".
    - *Done when* each entry opens the drawer at the right topic.
- [ ] **20. Add the library link.** Put a `text` link "Browse every metric" with a trailing `ArrowRight` in the drawer body. It goes to `/strategies?tab=metrics&metric=<topic>`.
    - *Done when* the link opens the Metrics tab at the same topic.

> [!WARNING]
> Do not add an entry point inside `CompareAnswersDrawer`. A drawer never opens another drawer.

> [!WARNING]
> Keep the header text of each Scoreboard column. The info button sits after it, so the sort target does not move.

## Changes

### `src/features/experiments/model/experiment-detail-search.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/experiment-detail-search.ts
@@ -25,2 +25,4 @@ export const experimentDetailSearchSchema
 	question: z.string().min(1).optional().catch(undefined),
+	/** The metric or verdict topic that the Metric explainer drawer shows. */
+	explain: z.string().min(1).optional().catch(undefined),
 });
```

### `src/features/experiments/ui/MetricExplainer.tsx` (new)

Pseudocode:

1. Props: `topic: ExplainedTopic`, `onTopicChange(topic)`, `footer?: ReactNode`.
2. Read `explainer = METRIC_EXPLAINERS[topic]` and `entry = metricSceneOf(topic)`.
3. Render the topic `Select` (`SelectGroup` per group, `SelectLabel` with the group label).
4. Render the summary, then a `needsTestset` tag when true.
5. If `entry`, render `ExplainerPlayer` with `sceneKey={topic}`, `meta="One example question on the Noctule Corp sample."` and `legend={METRIC_LEGEND}`.
6. Render the `Section` "How it works" with the sentences, then the formula in mono, then the example.
7. Render the "Good for" and "Watch out for" columns with the `explainer-section` classes.
8. Render `footer`.

### `src/features/experiments/ui/ExperimentDetailPage.tsx`

Pseudocode:

1. Read `search.explain`.
2. `openExplainer(topic)` navigates with `{ ...search, explain: topic }`.
3. `closeExplainer()` navigates with `explain: undefined`.
4. Pass `onExplain={openExplainer}` to the views.
5. Render `<MetricExplainerDrawer topic={search.explain ? explainedTopicOf(search.explain) : null} … />` as a sibling of the body.

> [!DECISION]
> The open drawer lives in a search param, as `?question=` and `?duel=` do (rule 9). A shared link opens the same explanation.

> [!DECISION]
> The drawer has no `primary` action. It teaches and changes nothing, so Close is the only footer action.
