# Metric library

| | |
|---|---|
| **What changes** | The Architectures screen gets a Metrics tab that lists every metric beside its explainer. |
| **Who notices** | Users who want to learn the metrics before or without an experiment. |
| **Files** | 1 new · 6 edited · 0 deleted |
| **Depends on** | [Metric explainer drawer](../04-metric-explainer-drawer/spec.md) |

## Today → Proposed

**Today.** The Architectures screen is a list of architectures beside the selected one. No screen lists the metrics.

**Proposed.** Two underline tabs sit under the page header: Architectures and Metrics. The Metrics tab shows the topics grouped as the Scoreboard groups them, beside the `MetricExplainer` of the selected topic.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `src/features/experiments/ui/MetricLibrary.tsx` | `NEW` | `~+90` | The grouped topic list beside `MetricExplainer`. Reads and writes `/strategies` search. |
| `src/features/experiments/index.ts` | `EDIT` | `~+1` | Export `MetricLibrary`. |
| `src/features/strategies/model/strategies-search.ts` | `EDIT` | `~+3` | Add `tab` and `metric`. |
| `src/features/strategies/ui/StrategiesPage.tsx` | `EDIT` | `~+25 −3` | Underline tabs. Render the `metricLibrary` slot on the Metrics tab. |
| `src/routes/strategies.tsx` | `EDIT` | `~+3 −1` | Pass `<MetricLibrary />` as the slot. |
| `DESIGN.md` | `EDIT` | `~+1 −1` | Architectures row of the current map: the Metrics tab. Experiments row: the metric explainer drawer. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+2` | Rule 14 and the Experiments paragraph name the tab, the drawer and the slot. |

## What the user sees

```text
[≡] Architectures
 Architectures   Metrics                       ← underline tabs (?tab=)
 ────────────────━━━━━━━──────────────────────
 JUDGE                 │ Precision@k
   Correct             │ Of what the search sent, how much was useful.
   Complete            │ ▸ animated ranked list
 RETRIEVAL             │ How it works · Formula · Example
   Hit@k               │ Good for        Watch out for
 ▌ Precision@k         │
   Source recall …     │
 VERDICT               │
   How we pick a winner│
```

## Steps

### Unit 6 — `feat(strategies): add a metrics tab to the architectures screen`

- [ ] **21. Extend the search schema.** Add `tab: z.enum(["architectures", "metrics"])` and `metric: z.string()`, both optional with `.catch(undefined)`.
    - *Done when* `/strategies?tab=metrics&metric=bogus` opens the Metrics tab at the first topic.
- [ ] **22. Add the tabs to `StrategiesPage`.** Add a `metricLibrary: ReactNode` prop. Keep the architecture list and detail under the Architectures tab.
    - *Done when* the old links `/strategies?architecture=…&view=explain` still open the same view.
- [ ] **23. Build `MetricLibrary`.** Show the group labels as captions and each topic as a row. The current topic has the Graphite fill.
    - *Done when* a click on a row changes `?metric=` and the explainer.
- [ ] **24. Pass the slot from the route.** The route renders `<StrategiesPage search={…} metricLibrary={<MetricLibrary />} />`.
    - *Done when* `strategies` imports nothing from `experiments`.
- [ ] **25. Update the current map and the architecture document.** Name the Metrics tab, the drawer and the slot.
    - *Done when* the two documents describe the screen as built.

> [!WARNING]
> Do not frame the topic list. A list item is never a box. Only the current topic gets a fill (DESIGN.md section 4).

## Changes

### `src/features/strategies/model/strategies-search.ts`

```diff
--- a/apps/web-frontend-ui/src/features/strategies/model/strategies-search.ts
+++ b/apps/web-frontend-ui/src/features/strategies/model/strategies-search.ts
@@ -3,4 +3,7 @@ export const strategiesSearchSchema
 export const strategiesSearchSchema = z.object({
+	tab: z.enum(["architectures", "metrics"]).optional().catch(undefined),
 	architecture: z.string().optional().catch(undefined),
 	view: z.enum(["settings", "explain"]).optional().catch(undefined),
+	/** The metric that the Metrics tab explains; the topic list decides which exist. */
+	metric: z.string().optional().catch(undefined),
 });
```

### `src/routes/strategies.tsx`

```diff
--- a/apps/web-frontend-ui/src/routes/strategies.tsx
+++ b/apps/web-frontend-ui/src/routes/strategies.tsx
@@ -19,3 +20,8 @@ function StrategiesRoute
 function StrategiesRoute() {
-	return <StrategiesPage search={Route.useSearch()} />;
+	return (
+		<StrategiesPage
+			search={Route.useSearch()}
+			metricLibrary={<MetricLibrary />}
+		/>
+	);
 }
```

> [!DECISION]
> The route passes `MetricLibrary` as a slot. `experiments` already depends on `strategies`, so the reverse import makes a cycle (rule 4).

> [!DECISION]
> The library lives on the Architectures screen, not in a new sidebar section. Only the six sections are level 1, and Architectures is already the place that teaches how a pipeline works.
