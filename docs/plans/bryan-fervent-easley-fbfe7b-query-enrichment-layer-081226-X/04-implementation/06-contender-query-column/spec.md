# Contender Query column

| | |
|---|---|
| **What changes** | Each contender row on New experiment, step 2, opens with a Query column. It turns techniques on, tunes them and picks the enrichment model. |
| **Who notices** | Users who build an experiment. |
| **Files** | 4 new · 13 edited · 0 deleted |
| **Depends on** | [Server wiring](../05-server-wiring/spec.md) |

## Today → Proposed

**Today.** The pipeline of a contender starts with its first retrieval stage. A contender can override only its language model and its embedding model.

**Proposed.** A first column, **Query**, shows one toggle per technique that the architecture supports. Each enabled technique shows its settings below the toggles. The enrichment model picker shows when an LLM technique is on. Each toggle has an info button that opens the explainer drawer of module 7.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+120 −0` | Regenerated with `pnpm generate:api`. |
| `apps/web-frontend-ui/src/features/strategies/api/enrichment-queries.ts` | `NEW` | `~+20` | `enrichmentQueries.catalog()` for `GET /rag/query-enrichment`. |
| `apps/web-frontend-ui/src/features/strategies/model/query-enrichment.ts` | `NEW` | `~+70` | Type aliases, `ENRICHMENT_ORDER`, `ENRICHMENT_COPY` (label, icon, short line), `enrichmentSettingsRequest`. |
| `apps/web-frontend-ui/src/features/strategies/index.ts` | `EDIT` | `~+8 −0` | Export the new queries, types and helpers. |
| `apps/web-frontend-ui/src/routes/experiments/new.tsx` | `EDIT` | `~+1 −0` | Prefetch the enrichment catalog. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts` | `EDIT` | `+9 −1` | `enrichment` and `enrichmentModel` on the draft, their helpers, the name and the changed count. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts` | `EDIT` | `+17 −1` | A leading Query column with the `queryEnrichment` setting. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts` | `EDIT` | `+3 −0` | Send `query_enrichment` and the `enrichment_llm` override. |
| `apps/web-frontend-ui/src/features/experiments/ui/QueryEnrichmentControl.tsx` | `NEW` | `~+140` | The toggles, the settings and the model picker of one contender. |
| `apps/web-frontend-ui/src/features/experiments/ui/ContenderRow.tsx` | `EDIT` | `~+12 −1` | Render the control for the `queryEnrichment` setting; draw the Query stage node. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentForm.tsx` | `EDIT` | `~+20 −0` | Read the enrichment catalog; hold the open drawer state (module 7). |
| `apps/web-frontend-ui/src/features/experiments/model/stage-latency.ts` | `EDIT` | `~+3 −0` | Add the `query_enrichment` group, "Query enrichment". |
| `apps/web-frontend-ui/src/features/providers/model/provider-roles.ts` | `EDIT` | `~+6 −0` | Label, capability and fallback of `enrichment_llm`. |
| `apps/web-frontend-ui/src/features/providers/model/model-catalog.ts` | `EDIT` | `~+3 −1` | `enrichment_llm` falls back to the LLM. |
| `apps/web-frontend-ui/src/features/experiments/ui/ContenderModelPicker.tsx` | `EDIT` | `~+2 −1` | Accept the `enrichment` slot with capability `llm`. |
| `apps/web-frontend-ui/src/shared/styles/sections/testsets-experiments.css` | `EDIT` | `~+45 −0` | `.enrichment-toggles`, `.enrichment-toggle` and their `aria-pressed` state. |
| `apps/web-frontend-ui/src/features/experiments/model/query-enrichment-draft.ts` | `NEW` | `~+60` | Pure helpers: toggle, set, strip unsupported, request body. |

## What the user sees

```text
BEFORE                                         AFTER
┌─ 1 ─ Simple ─────────────────────────────┐   ┌─ 1 ─ Simple ───────────────────────────────────────────────┐
│ ┌Vector─────────┐ ┌Select──┐ ┌Answer───┐ │   │ ┌Query───────────┐ ┌Vector───────┐ ┌Select─┐ ┌Answer──┐ │
│ │ Index  [v]    │ │ top_k  │ │ Model   │ │   │ │ [Route  ⓘ]     │ │ Index [v]   │ │ top_k │ │ Model  │ │
│ │               │ │        │ │         │ │   │ │ [Rewriteⓘ] ●   │ │             │ │       │ │        │ │
│ └───────────────┘ └────────┘ └─────────┘ │   │ │ [Decompose ⓘ]  │ │             │ │       │ │        │ │
└──────────────────────────────────────────┘   │ │ [Expand ⓘ] ●   │ │             │ │       │ │        │ │
                                               │ │ [HyDE ⓘ]       │ │             │ │       │ │        │ │
                                               │ │ Max terms - 4 +│ │             │ │       │ │        │ │
                                               │ │ Model [gpt…]   │ │             │ │       │ │        │ │
                                               │ └────────────────┘ └─────────────┘ └───────┘ └────────┘ │
                                               └────────────────────────────────────────────────────────────┘
The pipeline starts at retrieval              ● = on (violet, aria-pressed). ⓘ opens the drawer at that technique.
```

## Steps

### Unit 10 — `feat(web): choose query enrichment per contender`

- [ ] **31. Regenerate the wire types.** Run `pnpm generate:api`. Add the aliases and `enrichmentQueries.catalog()` in `features/strategies`.
    - *Done when* `pnpm typecheck` passes.
- [ ] **32. Extend the draft.** Add `enrichment` and `enrichmentModel` to `ContenderDraft`. Write the pure helpers in `query-enrichment-draft.ts`.
    - *Done when* `withStrategy(draft, "agentic")` keeps only rewriting.
- [ ] **33. Add the Query column.** Prepend the column in `contenderColumns`. Render `QueryEnrichmentControl` for its setting.
    - *Done when* every contender row shows the Query column first, with only the techniques its architecture supports.
- [ ] **34. Send the configuration.** Add `query_enrichment` and the `enrichment_llm` override in `contenderRequest`.
    - *Done when* the POST body of a contender with expansion holds `{"expansion": {"maximum_terms": 4}}` and nulls for the others.
- [ ] **35. Show the new latency group and role.** Add the `query_enrichment` latency group and the `enrichment_llm` role labels.
    - *Done when* the Latency tab of an experiment with enrichment shows a "Query enrichment" band.

> [!WARNING]
> Send every setting of an enabled technique, not only the changed ones. `openapi-typescript` marks each defaulted field as required, so build each settings object from the catalog defaults, then the changed values.

> [!WARNING]
> Disable the routing toggle when the catalog marks it unavailable. Show the reason in its tooltip, and keep the info button active.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts
@@ -1,26 +1,35 @@
 import { DEFAULT_INDEX_ID } from "@/features/knowledge-bases";
 import type { ProviderSelection } from "@/features/providers";
 import {
+	type EnrichmentTechnique,
 	formatParameterValue,
 	type ParameterSpec,
 	type ParameterValue,
 	type StrategyName,
 	type StrategyParameterCatalog,
 } from "@/features/strategies";
 
+/** A technique is on when it has an entry; the entry holds only its changed settings. */
+export type EnrichmentDraft = Readonly<
+	Partial<Record<EnrichmentTechnique, Readonly<Record<string, ParameterValue>>>>
+>;
+
 /**
  * One contender of a new experiment: an architecture with its own index, parameters and models.
  * Parameters hold only the values that differ from the backend default; a null model means the
  * contender uses the shared model chosen for the whole experiment.
  */
 export interface ContenderDraft {
 	contenderId: string;
 	strategy: StrategyName;
 	indexId: string;
 	parameters: Readonly<Record<string, ParameterValue>>;
+	enrichment: EnrichmentDraft;
 	languageModel: ProviderSelection | null;
+	enrichmentModel: ProviderSelection | null;
 	embeddingModel: ProviderSelection | null;
 }
 
 /** The index setting also holds the embedding model, because an index is searched only with its own model. */
-export type ContenderSetting = "index" | "languageModel";
+export type ContenderSetting = "queryEnrichment" | "index" | "languageModel";
```

Also update in this file:
- `newContender` and `duplicatedContender`: start with `enrichment: {}` and `enrichmentModel: null`, or copy them.
- `withStrategy`: keep only the techniques in `catalog.enrichment_techniques`.
- `changedSettingCount`: count each enabled technique as one change, plus each changed setting.
- `contenderName`: append `+ Rewrite`, `+ Route`, … in `ENRICHMENT_ORDER`, after the architecture name.

### `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts
@@ -11,6 +11,17 @@ export interface ContenderStageColumn {
 	stages: readonly PipelineStage[];
 	parameters: readonly ParameterSpec[];
 	settings: readonly ContenderSetting[];
 }
 
+// Query enrichment is optional and the same for every architecture, so the catalog pipeline
+// does not hold it; the row draws it as its own first stage.
+export const QUERY_STAGE: PipelineStage = {
+	id: "query_enrichment",
+	label: "Query",
+	kind: "model",
+	model_call: null,
+	parameter_names: [],
+};
+
 const indexOfColumn = (
@@ -50,7 +61,11 @@ export function contenderColumns(
 	const lastColumn = columns.length - 1;
-	return columns.map((stages, position) => {
+	const queryColumn: ContenderStageColumn = {
+		stages: [QUERY_STAGE],
+		parameters: [],
+		settings: ["queryEnrichment"],
+	};
+	const pipelineColumns = columns.map((stages, position) => {
 		const settings: ContenderSetting[] = [];
 		if (position === retrievalColumn) settings.push("index");
 		if (position === languageModelColumn) settings.push("languageModel");
@@ -63,4 +78,5 @@ export function contenderColumns(
 		};
 	});
+	return catalog.enrichment_techniques.length ? [queryColumn, ...pipelineColumns] : pipelineColumns;
 }
```

### `apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts
@@ -23,6 +23,7 @@ function contenderOverrides(contender: ContenderDraft): ProviderSelections {
 	const overrides: ProviderSelections = {};
 	if (contender.languageModel) overrides.llm = contender.languageModel;
+	if (contender.enrichmentModel) overrides.enrichment_llm = contender.enrichmentModel;
 	if (contender.embeddingModel) overrides.embedding = contender.embeddingModel;
 	return chosenProviders(overrides);
 }
 
 const contenderRequest = (
 	contender: ContenderDraft,
 	catalog: StrategyParameterCatalog | undefined,
+	enrichmentCatalog: readonly EnrichmentTechniqueCatalog[],
 ): ContenderRequest => ({
@@ -38,6 +41,7 @@ const contenderRequest = (
 	parameters: Object.keys(contender.parameters).length
 		? { [contender.strategy]: contender.parameters }
 		: {},
+	query_enrichment: queryEnrichmentRequest(contender.enrichment, enrichmentCatalog),
 	providers: contenderOverrides(contender),
 });
```

### `apps/web-frontend-ui/src/features/experiments/ui/QueryEnrichmentControl.tsx` (new)

```tsx
interface QueryEnrichmentControlProps {
	contender: ContenderDraft;
	techniques: readonly EnrichmentTechniqueCatalog[];   // only the ones the architecture supports
	onChange: (enrichment: EnrichmentDraft) => void;
	onEnrichmentModelChange: (model: ProviderSelection | null) => void;
	onExplain: (technique: EnrichmentTechnique) => void;  // opens the drawer at this technique
}

// Layout, top to bottom, inside the existing .contender-stage-settings:
// 1. <div className="enrichment-toggles" role="group" aria-label="Query enrichment">
//      one row per technique: a native <button className="enrichment-toggle" aria-pressed>
//      with the technique icon and label, then <IconButton icon={Info} label={`How ${label} works`} />.
// 2. For each enabled technique: its ParameterSpecs through CompactNumberSetting / CompactBooleanSetting,
//    labelled "<Technique> · <setting title>".
// 3. When an LLM technique is on: CompactField "Enrichment model" with ContenderModelPicker
//    (capability "llm", empty = "Same as the LLM default").
// 4. When routing is on: one 12px line "Routes with the experiment's decision model", icon Split.
```

> [!DECISION]
> Draw the toggles as native `button` elements with `aria-pressed`, styled by a section class. Rule 17 allows bespoke toggles, and the existing architecture switch uses the same pattern.

UI checks:
- **Earned containers.** A toggle is a control (role 2): Graphite fill, hairline, violet when pressed. The Query column is one more stage inside the existing pipeline canvas; it adds no frame. The settings reuse `CompactSetting` frames (controls).
- **Button ladder.** The info button is an `IconButton` (rung 5) on an item. No `primary` or `secondary` button is added to the row.
- **Navigation levels.** No new screen. New experiment stays level 2.
