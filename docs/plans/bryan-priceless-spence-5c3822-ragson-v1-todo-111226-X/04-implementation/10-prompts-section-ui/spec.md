# Prompts section and the answer approach picker (CER-91)

| | |
|---|---|
| **What changes** | A new Prompts section lists, shows and edits answer approaches. Each contender picks one in its Answer stage. Setup shows the approach of each contender. |
| **Who notices** | The user. |
| **Files** | 13 new · 10 edited · 0 deleted |
| **Depends on** | [Prompt library API](../09-prompt-library-api/spec.md) |

## Today → Proposed

**Today.** No screen shows prompt text. Setup shows version hashes only.

**Proposed.** `/prompts` (level 1) is a `DataTable` of the built-in and saved approaches. `/prompts/$promptId` (level 2) shows the approach and every rendered answer prompt. `/prompts/new` and `/prompts/$promptId/edit` (level 2) share one form. New experiment shows "Answer approach" under the Answer stage.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/prompts/api/prompt-queries.ts` | `NEW` | `+30` | `promptQueries.list()`, `promptQueries.detail(id)`. |
| `apps/web-frontend-ui/src/features/prompts/api/prompt-mutations.ts` | `NEW` | `+60` | Create, update, delete, batch delete. |
| `apps/web-frontend-ui/src/features/prompts/model/prompt-types.ts` | `NEW` | `+12` | Wire aliases. |
| `apps/web-frontend-ui/src/features/prompts/model/prompt-form.ts` | `NEW` | `+40` | zod form schema; `promptFormReturn(from)`. |
| `apps/web-frontend-ui/src/features/prompts/model/prompt-form.test.ts` | `NEW` | `+40` | Tests. |
| `apps/web-frontend-ui/src/features/prompts/ui/PromptsPage.tsx` | `NEW` | `+110` | Level 1: header, figure strip, `DataTable`. |
| `apps/web-frontend-ui/src/features/prompts/ui/PromptDetailPage.tsx` | `NEW` | `+100` | Level 2: approach, locked contract, rendered prompts. |
| `apps/web-frontend-ui/src/features/prompts/ui/PromptFormPage.tsx` | `NEW` | `+120` | Level 2: name, description, approach `Textarea`, contract read-only. |
| `apps/web-frontend-ui/src/features/prompts/ui/AnswerApproachSelect.tsx` | `NEW` | `+60` | `CompactField` + `Select` grouped Built in / Saved. |
| `apps/web-frontend-ui/src/features/prompts/index.ts` | `NEW` | `+8` | Public surface. |
| `apps/web-frontend-ui/src/routes/prompts/index.tsx` | `NEW` | `+20` | Level 1 route. |
| `apps/web-frontend-ui/src/routes/prompts/new.tsx`, `$promptId.tsx`, `$promptId/edit.tsx` | `NEW` | `+60` | Level 2 routes. |
| `apps/web-frontend-ui/src/app/shell/sections.ts` | `EDIT` | `+9` | Section `/prompts`, Configure, `ScrollText`, shortcut `8`. |
| `apps/web-frontend-ui/src/app/shell/console-signals.ts` | `EDIT` | `~+8` | Status line "{n} saved". |
| `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts` | `EDIT` | `~+20` | `answerApproach` field, setting `"answerApproach"`, changed count, name part. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts` | `EDIT` | `~+3` | Put `"answerApproach"` under the answer column. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts` | `EDIT` | `~+4` | Send `answer_approach`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ContenderRow.tsx` | `EDIT` | `~+8` | Render `AnswerApproachSelect`. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-setup.ts` | `EDIT` | `~+12` | An "Answer approach" row first in the Prompts group. |
| `apps/web-frontend-ui/src/shared/styles/sections/prompts.css` | `NEW` | `+40` | `.prompt-text` code block, contract block. |
| `apps/web-frontend-ui/src/shared/styles/global.css` | `EDIT` | `+1` | Import `prompts.css`. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+6` | Folder tree, domain map row, feature order. |
| `DESIGN.md` | `EDIT` | `~+3` | Section icon table and navigation map row. |

## What the user sees

```text
Prompts (level 1)
┌──┐ Prompts                                                [+ New prompt]
└──┘ How the answer model is told to answer
Approaches 5 │ Saved 2
┌ DataTable ────────────────────────────────────────────────────────────┐
│ Name ▲          Source     Updated      Approach                       │
│ Direct      ›   Built in   ·            (no approach: today's prompt)  │
│ Quote first ›   Built in   ·            Before you answer, find the…  │
│ Reason first›   Built in   ·            Before you answer, decide…    │
│ Legal tone  ›   Saved      2026-12-10   Answer like a contract cle…  ✎ 🗑 │
└───────────────────────────────────────────────────────────────────────┘

New experiment, Answer stage
  Answer approach  [Quote first ▾]   (violet frame: changed from Direct)
```

## Steps

### Unit 15 — `feat(web): add the prompts section`

- [ ] **1. Add the feature folder.** Copy the shape of `features/testsets`. Add `prompts` to the feature order before `experiments`.
    - *Done when* `pnpm check` passes.
- [ ] **2. Add the list screen.** `PageHeader` with `primary` "New prompt" (`Plus`) linking to `/prompts/new`. A figure strip with the approach count and the saved count. A `DataTable` with selection only on saved rows, and a bulk delete.
    - *Done when* built-in rows show a disabled box with the tooltip "Built-in approaches can not be deleted".
- [ ] **3. Add the detail screen.** `BackLink` to Prompts. The approach text, the locked contract, then one `Section` per rendered prompt with its `used_by` and version. Saved prompts get a `secondary` "Edit" (`Pencil`) and a `quiet` danger `ConfirmButton`.
    - *Done when* Quote first shows six rendered prompts.
- [ ] **4. Add the form screen.** `StepBar` with Cancel (`quiet`) and Save (`primary`). The contract shows read-only under the `Textarea`. Unsaved edits ask before leaving (`useBlocker`).
    - *Done when* Save returns to the screen in `from`.
- [ ] **5. Add the section.** Add `/prompts` to `sections.ts` and the status line.
    - *Done when* `⌘8` opens Prompts and the sidebar shows "2 saved".

### Unit 16 — `feat(experiments): pick an answer approach per contender`

- [ ] **6. Add the draft field.** Default Direct. A change adds the approach name to `contenderName`.
    - *Done when* the request body sends `{source, approach_id}` only when the approach is not Direct.
- [ ] **7. Render the picker.** `AnswerApproachSelect` sits under the Answer column, after "Context".
    - *Done when* a saved prompt shows under the "Saved" group.
- [ ] **8. Show it in Setup.** The Prompts group starts with "Answer approach" by name. A different approach is violet.
    - *Done when* the Setup tab of a two-approach experiment shows both names.

> [!WARNING]
> Update `project-architecture.md` and `DESIGN.md` in Unit 15. Both list the sections, and the project rules require that they match the code.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | The `DataTable` and the prompt code blocks are data canvases. The contract block is a code block, not a card. |
| Button ladder | List: one `primary` (New prompt); rows have `IconButton` Edit and an icon `ConfirmButton`. Detail: `secondary` Edit, `quiet` danger Delete. Form: `primary` Save, `quiet` Cancel. |
| Navigation level | `/prompts` level 1. Detail, new and edit are level 2 with `BackLink`. No drawer. |
| Predictability | One name per approach on every screen ("Quote first"). Built-in versus saved shows as a Source column. Coral only for the delete confirm. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/app/shell/sections.ts`

```diff
--- a/apps/web-frontend-ui/src/app/shell/sections.ts
+++ b/apps/web-frontend-ui/src/app/shell/sections.ts
@@ -12,6 +12,7 @@ export type SectionPath =
 	| "/strategies"
 	| "/providers"
 	| "/infrastructure"
+	| "/prompts"
 	| "/mcp";
@@ -80,6 +81,14 @@ export const SECTIONS: SectionInfo[] = [
 	},
+	{
+		path: "/prompts",
+		label: "Prompts",
+		description: "Answer approaches",
+		group: "Configure",
+		shortcutKey: "8",
+		Icon: ScrollText,
+	},
 	{
 		path: "/mcp",
```

### `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts
@@ -25,6 +25,7 @@ export interface ContenderDraft {
 	enrichment: EnrichmentDraft;
+	answerApproach: AnswerApproachChoice;
 	languageModel: string | null;
@@ -46,1 +47,1 @@
-export type ContenderSetting = "queryEnrichment" | "index" | "languageModel";
+export type ContenderSetting = "queryEnrichment" | "index" | "languageModel" | "answerApproach";
```
