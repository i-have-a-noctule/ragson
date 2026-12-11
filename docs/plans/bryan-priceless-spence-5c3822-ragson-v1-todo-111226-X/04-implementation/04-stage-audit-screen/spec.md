# Stage audit screen (CER-110)

| | |
|---|---|
| **What changes** | A level 2 screen shows one answer stage by stage: query, candidates, selection, rerank, prompt and answer. |
| **Who notices** | The user, from the Questions tab and the Compare answers drawer. |
| **Files** | 6 new · 6 edited · 0 deleted |
| **Depends on** | [Stage audit capture](../03-stage-audit-capture/spec.md) |

## Today → Proposed

**Today.** The Compare answers drawer shows the final passages and the stage times. No screen reads the trace.

**Proposed.** "Audit" on a Questions row and on each answer of the drawer opens `/experiments/$experimentId/cases/$caseId`. A `Select` in the header switches the contender. Back returns to the Questions tab with its filters.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/routes/experiments/$experimentId_.cases.$caseId.tsx` | `NEW` | `+30` | Level 2 route; search `contender`, `questions`, `order`. |
| `apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts` | `EDIT` | `~+12` | `experimentQueries.runAudit(...)`. |
| `apps/web-frontend-ui/src/features/experiments/model/run-audit.ts` | `NEW` | `+90` | `auditStageViews(stages)`: label, icon, kept and dropped rows, rank moves. |
| `apps/web-frontend-ui/src/features/experiments/model/run-audit.test.ts` | `NEW` | `+80` | Tests of the view builder. |
| `apps/web-frontend-ui/src/features/experiments/ui/RunAuditPage.tsx` | `NEW` | `+140` | The screen. |
| `apps/web-frontend-ui/src/features/experiments/ui/AuditStageSection.tsx` | `NEW` | `+110` | One stage: heading, queries, passage `Table`, drops, prompt code block. |
| `apps/web-frontend-ui/src/features/experiments/ui/QuestionsView.tsx` | `EDIT` | `~+8` | "Audit" text link per row. |
| `apps/web-frontend-ui/src/features/experiments/ui/CompareAnswersDrawer.tsx` | `EDIT` | `~+8` | "Audit this answer" link per contender. |
| `apps/web-frontend-ui/src/features/experiments/index.ts` | `EDIT` | `+1` | Export `RunAuditPage`. |
| `apps/web-frontend-ui/src/features/strategies/ui/ArchitectureDetail.tsx` | `EDIT` | `~+2 −2` | Export `PipelineFlow`. |
| `apps/web-frontend-ui/src/features/strategies/index.ts` | `EDIT` | `+1` | Export `PipelineFlow`. |
| `apps/web-frontend-ui/src/shared/styles/sections/experiments.css` | `EDIT` | `~+40` | `.audit-stage*` rules. |

## What the user sees

```text
← Experiment
┌──┐ Question audit                       [Contender: Hybrid + rerank ▾]
└──┘ How many days does the refund take?
Query ─▶ Retrieve ─▶ Fuse ─▶ Rerank ─▶ Select ─▶ Prompt ─▶ Answer   (teal flow)

⌕ Query                                           12 ms
  Searched: "refund days" · "refund period policy"
──────────────────────────────────────────────────────
≡ Rerank · cross encoder                          84 ms
  #  Source              Score   Was   Status
  1  policies/refund.md   92%    4     Kept
  2  faq/payments.md      71%    1     Kept
  9  blog/2021.md         12%    2     Cut by top_k
──────────────────────────────────────────────────────
✎ Prompt sent · answer.generate · 3f9a1c…          [code block]
✓ Answer · Correct 100%
```

## Steps

### Unit 6 — `feat(experiments): add the run audit screen`

- [ ] **1. Add the query and the view model.** `auditStageViews` turns stages into rows. Show scores as percentages and stage times with `formatStageTime`.
    - *Done when* `run-audit.test.ts` covers a rank move, a drop reason and an empty audit.
- [ ] **2. Add the route.** Use the un-nested file name `$experimentId_.cases.$caseId.tsx`, so the experiment screen does not become a layout. Validate the search with zod and prefetch the audit.
    - *Done when* the URL opens the screen in the Experiments section.
- [ ] **3. Build the screen.** `BackLink` to the experiment with `view=questions` and the filters. `PageHeader` with the question and the contender `Select`. The teal `PipelineFlow` from `strategies`, then one unframed `Section` per stage.
    - *Done when* every stage of a hybrid rerank run shows, and an empty audit shows an `EmptyState`.
- [ ] **4. Link to it.** Add a `text` button "Audit" (`ListTree`, then `ArrowRight`) to each Questions row. Add the same link to each answer in the drawer.
    - *Done when* both links open the screen with the right contender.

> [!WARNING]
> Do not open the screen in a drawer. The drawer is level 3 and the audit has its own picker and many stages.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | The passage `Table` and the prompt code block are data canvases. Stages are unframed `Section`s. |
| Button ladder | No `primary`: the screen starts nothing. "Audit" links are `text`. Back is `quiet`. |
| Navigation level | Level 2, child of Experiments, with `BackLink`. |
| Predictability | Contenders by name. Scores as percentages. "Kept" is violet only on the stage that decides; drops are neutral, never coral. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/experiments/model/run-audit.ts` (new)

```ts
export type AuditStage = Schemas["AuditStage"];

export interface AuditStageView {
	key: string;
	label: string;
	icon: LucideIcon;
	latency: string | null;
	searchQueries: readonly string[];
	rows: readonly AuditPassageRow[];
	drops: readonly AuditDropRow[];
	prompt: AuditPrompt | null;
	answer: string | null;
	note: string | null;
}

export function auditStageViews(stages: readonly AuditStage[]): AuditStageView[];
```

### `apps/web-frontend-ui/src/routes/experiments/$experimentId_.cases.$caseId.tsx` (new)

```tsx
const searchSchema = z.object({
	contender: z.string().optional(),
	questions: questionFilterSchema.optional(),
	order: questionOrderSchema.optional(),
});

export const Route = createFileRoute("/experiments/$experimentId_/cases/$caseId")({
	validateSearch: searchSchema,
	loader: ({ context, params }) => {
		void context.queryClient.prefetchQuery(experimentQueries.detail(params.experimentId));
	},
	component: () => <RunAuditPage {...Route.useParams()} search={Route.useSearch()} />,
});
```
