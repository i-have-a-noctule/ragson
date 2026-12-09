# Enrichment in results

| | |
|---|---|
| **What changes** | The Compare drawer of the Questions tab shows, for each contender, the queries it searched and the folders it searched in. |
| **Who notices** | Users who read an experiment result. |
| **Files** | 1 new · 3 edited · 0 deleted |
| **Depends on** | [Enriched retrieval](../04-enriched-retrieval/spec.md), [Contender Query column](../06-contender-query-column/spec.md) |

## Today → Proposed

**Today.** The Compare drawer shows the question, the expected answer and each contender's answer, judge scores, metrics, passages and stage times.

**Proposed.** Each contender answer also has a **Query enrichment** collapsible when `RAGResult.enrichment` is present. It lists the techniques in order, the final search queries, the chosen root folders, and a notice when the route was widened.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts` | `EDIT` | `+17 −0` | `enrichmentView(result)`: the rows the drawer renders. |
| `apps/web-frontend-ui/src/features/experiments/ui/ContenderEnrichment.tsx` | `NEW` | `~+60` | The collapsible: techniques, queries (mono), folders (tags), the widened notice. |
| `apps/web-frontend-ui/src/features/experiments/ui/CompareAnswersDrawer.tsx` | `EDIT` | `~+3 −0` | Render `ContenderEnrichment` under each answer, before the passages. |
| `apps/web-frontend-ui/src/shared/styles/sections/testsets-experiments.css` | `EDIT` | `~+12 −0` | List spacing for the queries. |

## What the user sees

```text
Contender 2 · Simple + Route + Rewrite                         Judge 0.92
  Answer ...
  ▾ Query enrichment                                    Clock 412 ms
      Route        policies, finance
      Rewrite      "Refund eligibility for early subscription cancellation"
      Searched     Refund eligibility for early subscription cancellation
  ▸ Passages (5)
  ▸ Stage times
```

## Steps

### Unit 13 — `feat(web): show what query enrichment did on each answer`

- [ ] **42. Add the view model.** Write `enrichmentView` in `question-inspector.ts`. It returns `null` when `result.enrichment` is absent.
    - *Done when* a result with decomposition returns one row per sub-question.
- [ ] **43. Render the collapsible.** Write `ContenderEnrichment` and render it in the Compare drawer under each answer.
    - *Done when* a contender with routing shows its folders as tags, and a contender without enrichment shows nothing.

> [!NOTE]
> `Alert tone="notice"` shows "No passage in the routed folders; searched the whole index" when `route_widened` is true. It is information, not a failure.

## Changes

### `apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/question-inspector.ts
@@ -292,0 +293,17 @@ enrichmentView
+export interface EnrichmentView {
+	steps: readonly { technique: EnrichmentTechnique; label: string; detail: string; milliseconds: number }[];
+	searchQueries: readonly string[];
+	rootFolders: readonly string[];
+	isRouteWidened: boolean;
+}
+
+export function enrichmentView(result: RAGResult): EnrichmentView | null {
+	const enrichment = result.enrichment;
+	if (!enrichment) return null;
+	return {
+		steps: enrichment.steps.map((step) => stepView(step)),
+		searchQueries: enrichment.search_queries,
+		rootFolders: enrichment.root_folders,
+		isRouteWidened: enrichment.route_widened,
+	};
+}
```

`stepView` gives each technique its label from `ENRICHMENT_COPY` and a detail: the folders for routing, the queries for the others.

UI checks:
- **Earned containers.** The collapsible adds no frame; the folder tags are controls-style tags (role 2).
- **Button ladder.** No new button. The collapsible trigger is the existing `Collapsible` pattern.
- **Navigation levels.** No change. The Compare drawer stays level 3.
