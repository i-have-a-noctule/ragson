# Datasets UI Implementation

## Overview

Polish the Datasets section. It gets three entry points (generate with an agent, import CSV/JSON, create empty), one knowledge base per dataset, a generation page with live progress and plan, and generated-dataset details in the editor. Naming stays "Dataset" everywhere. Load the `frontend-design` skill before editing and follow `apps/web-frontend-ui/project-architecture.md` and `DESIGN.md`.

## Files to Modify/Create

All paths are under `apps/web-frontend-ui/src/`.

- **Wire types**
  - `shared/api/schema.gen.ts`: regenerate with `pnpm generate:api` after modules 06–07 and 09 (server side).
  - `features/datasets/model/dataset-types.ts`: aliases `DatasetSource`, `DatasetGenerationSummary`, `DatasetGeneration`, `DatasetGenerationRequest`, `DatasetGenerationSubmission`, `QueryType`, `TestPlan`.
- **Naming revert**
  - `app/shell/sections.ts:55`: label `"Test sets"` → `"Datasets"`.
  - `app/shell/sections.test.ts:12`: same.
- **Knowledge base selection**
  - `features/datasets/ui/KnowledgeBaseSelect.tsx` (new, replaces `KnowledgeBasePicker.tsx`): a single-choice radio list built on `OptionCheckbox`'s radio styling, or a native `<select>` when there are more than 6 knowledge bases. Props: `knowledgeBases`, `value: string | null`, `onChange(id)`, `disabled`.
  - `features/datasets/model/dataset-knowledge-bases.ts` (new) + test: `knowledgeBaseLabel(ids: readonly string[], namesById) -> string` ("noctule_corp", "noctule_corp +1", "No knowledge base") and `primaryKnowledgeBaseId(ids) -> string | null`.
- **Mutations and queries**
  - `features/datasets/api/dataset-mutations.ts`: add `useImportDatasetFile()` (multipart `POST /datasets/import-file`, with a `bodySerializer` building `FormData` and one documented `File` cast) and `useStartDatasetGeneration()` (`POST /datasets/generations`). Both invalidate `datasetKeys.all`. Remove `useImportDataset` if it's unused.
  - `features/datasets/api/dataset-generation-queries.ts` (new): `datasetGenerationQueryOptions(generationId)` with key `['datasets', 'generation', generationId]`, `refetchInterval: (q) => pollUntilTerminal(q.state.data?.status, FAST_POLL_INTERVAL_MS)` and `retry: false`.
- **Generation model logic**
  - `features/datasets/model/generation-steps.ts` (new) + test: the constants `GENERATION_STEPS = { reading: "Reading the knowledge base", planning: "Planning the test mix", writing: "Writing cases", saving: "Saving the dataset" }`, `generationCaption(progress) -> string` ("Writing cases · 12 / 30") and `generationPercent(progress) -> number | null`.
  - `features/datasets/model/query-types.ts` (new): labels + one-line "what it tests" per `QueryType` (the table in module 05). Used by the plan view and the editor's category filter.
- **Pages and forms**
  - `features/datasets/ui/DatasetsPage.tsx`:
    - header with the h1 "Datasets" and a one-line subhead;
    - an action bar: primary `Link` "Generate with an agent" to `/datasets/generate`, secondary "Import CSV or JSON" and "New empty dataset", each opening its inline panel;
    - then `DatasetList`.
  - `features/datasets/ui/DatasetList.tsx`: a table (`table.scoreboard` styles) with the columns Name (link), Knowledge base (`knowledgeBaseLabel`), Cases, Source (`StatusPill`-like tag: "Seed" / "Generated" / "Yours") and Updated. The empty state shows the three actions.
  - `features/datasets/ui/DatasetImportForm.tsx` (new, replaces `DatasetImportButton.tsx`):
    - fields: file input `accept=".csv,.json,text/csv,application/json"`, `KnowledgeBaseSelect`, optional name prefilled from the file stem;
    - a format hint ("CSV columns: question, expected_answer, optional category, expected_source_paths separated by |");
    - submit runs `useImportDatasetFile`, then navigates to the editor; errors go to `Alert` via `messageOf`.
  - `features/datasets/ui/DatasetCreateForm.tsx`: `KnowledgeBasePicker` → `KnowledgeBaseSelect`; sends `knowledge_base_ids: value ? [value] : []`.
  - `features/datasets/ui/DatasetEditorPage.tsx`:
    - `AssignmentBlock` becomes `KnowledgeBaseSelect`. Saving calls `PUT /datasets/{id}/knowledge-bases` with `[chosen]`. When the dataset has more than 1 id, show a note: "This dataset is linked to N knowledge bases. Saving keeps only the one you choose."
    - Add a `GenerationBlock` shown when `dataset.source === "generated"`: model, kept/dropped, and the plan table (type, count, rationale).
    - Category filter labels come from `query-types.ts` when they match.
  - `features/datasets/ui/DatasetGenerationPage.tsx` (new):
    - props `{ generationId?: string; knowledgeBaseId?: string }`;
    - **without `generationId`:** a form with `KnowledgeBaseSelect` (preselected from the search param), `LanguageModelPicker`, a size segmented control 15/30/60 (default 30), optional name, and the submit button "Generate dataset". On success, `navigate({ search: { generationId }, replace: true })`.
    - **with `generationId`:** `GenerationProgress`.
  - `features/datasets/ui/LanguageModelPicker.tsx` (new, cloned from `features/knowledge-bases/ui/EmbeddingPicker.tsx:15-70`):
    - filters connections by the `llm` capability and uses `ModelCombobox` from `@/features/providers`;
    - defaults to `useProviderSelections().selections.llm`, else "Server default";
    - disables options with `supports_tool_calling === false`, adding the hint "Can't call tools".
  - `features/datasets/ui/GenerationProgress.tsx` (new):
    - `ProgressBar` (module 09) with `generationPercent` and `generationCaption`;
    - a rotating message from `GENERATION_MESSAGES` (module 09) via `useRotatingMessage`;
    - the plan table once `generation.plan` exists;
    - on `completed`, a summary ("28 cases kept, 4 dropped by the evidence check") and the primary link "Open dataset";
    - on `failed`, an `Alert` with the error and a "Try again" link;
    - a 404 shows "This generation is no longer running."
- **Route and exports**
  - `routes/datasets/generate.tsx` (new): `validateSearch` with zod `{ generationId: z.string().optional(), knowledgeBaseId: z.string().optional() }`. The loader prefetches `knowledgeBasesQueryOptions()` and, if there's a `generationId`, `datasetGenerationQueryOptions(id)`. It renders `<DatasetGenerationPage {...search} />`.
  - `features/datasets/index.ts`: export `DatasetGenerationPage`.
- **Removals and the KB page slot**
  - `features/datasets/model/dataset-cases.ts`: delete `datasetFileSchema`, `parseDatasetFile` and `withKnowledgeBaseAssignment` once they're unused (server parsing, single select); update `dataset-cases.test.ts`.
  - `features/datasets/ui/KnowledgeBaseDatasets.tsx`: a read-only list of this knowledge base's datasets (name link, cases, source tag) with the actions "Generate a dataset" (`/datasets/generate?knowledgeBaseId=`) and "Open Datasets". Remove the checkbox grid.
- **Experiments hint** (`features/experiments/ui/ExperimentForm.tsx`): when the selected dataset has `source === "generated"` and `generation.model` equals the judge model selection, show the hint "This dataset was written by the same model that judges answers; scores may favour it." Read-only and optional.

## Implementation Guidelines

- Rule 6: components never call the client; only `features/datasets/api/*` does.
- Rule 9: `generationId` and `knowledgeBaseId` live in search params, so a reload resumes polling.
- Rule 11: polling uses `refetchInterval` only.
- Rule 17: the only casts are the documented multipart `File` cast in `useImportDatasetFile`.
- Copy has no em-dashes and uses plain verbs. Buttons: "Generate dataset", "Import file", "Create dataset", "Open dataset".
- The source tag uses existing `.tag` styles. "Generated" uses the data accent role, not chartreuse.

```ts
// model/generation-steps.ts (orientative)
export const GENERATION_STEPS = { reading: "Reading the knowledge base", planning: "Planning the test mix",
  writing: "Writing cases", saving: "Saving the dataset" } as const;
export const generationCaption = (progress: ProgressUpdate | null | undefined): string => {
  if (!progress) return "Starting";
  const label = GENERATION_STEPS[progress.step as keyof typeof GENERATION_STEPS] ?? progress.step;
  return progress.total > 1 ? `${label} · ${progress.done} / ${progress.total}` : label;
};
```

## Dependencies

- Server modules 06, 07 and 09 (generated API types).
- Module 09 for `ProgressBar`, `useRotatingMessage` and the message pools.
- `@/features/providers` (`ModelCombobox`, `useProviderSelections`, `useProviders`).

## Integration Notes

- The feature-order rule (`strategies, health, providers → infrastructure, knowledge-bases → datasets → experiments → history`) is unchanged: datasets imports providers and knowledge-bases, not the reverse.
- **Vitest:**
  - `generation-steps.test.ts`: caption/percent for each step, unknown step, zero total.
  - `dataset-knowledge-bases.test.ts`: the label variants.
  - `sections.test.ts`: the label is "Datasets".
- **E2E check (task 11):** import a semicolon CSV with a BOM, generate on `general_example`, edit a generated case, change the KB on a legacy multi-KB dataset.
