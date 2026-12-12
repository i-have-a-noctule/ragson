# Web: the Evaluators tab and screens

| | |
|---|---|
| **What changes** | The Prompts section gets an Evaluators tab, and the user can create, edit, try and delete evaluators. |
| **Who notices** | The user, in the Prompts section. |
| **Files** | 15 new · 5 edited · 0 deleted |
| **Depends on** | [Server: evaluator library](../02-server-evaluator-library/spec.md) |

## Today → Proposed

**Today.** The Prompts section lists answer approaches only. There is no place to write a scoring rule.

**Proposed.** Prompts opens on two underline tabs, Answer approaches and Evaluators. The Evaluators tab lists the built-in and saved evaluators. New evaluator opens a level 2 screen with the instruction, variable chips, the pass and fail criteria, and a Try it region.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/evaluators/index.ts` | `NEW` | `~+25` | The public surface of the feature. |
| `apps/web-frontend-ui/src/features/evaluators/api/evaluator-queries.ts` | `NEW` | `~+30` | `evaluatorKeys`, `evaluatorsQueryOptions`, `evaluatorQueryOptions`, `useEvaluators`. |
| `apps/web-frontend-ui/src/features/evaluators/api/evaluator-mutations.ts` | `NEW` | `~+60` | Create, update, batch delete, and `useEvaluatorTrial`. |
| `apps/web-frontend-ui/src/features/evaluators/model/evaluator-types.ts` | `NEW` | `~+15` | Aliases of the generated wire types. |
| `apps/web-frontend-ui/src/features/evaluators/model/evaluator-form.ts` | `NEW` | `~+90` | Limits, zod schema, `readEvaluatorForm`, return navigation. |
| `apps/web-frontend-ui/src/features/evaluators/model/evaluator-placeholders.ts` | `NEW` | `+29` | Placeholder parsing and caret insertion. |
| `apps/web-frontend-ui/src/features/evaluators/model/evaluator-trial.ts` | `NEW` | `~+40` | The trial target, its call count and its label. |
| `apps/web-frontend-ui/src/features/evaluators/ui/EvaluatorsTab.tsx` | `NEW` | `~+150` | The `DataTable` of evaluators. |
| `apps/web-frontend-ui/src/features/evaluators/ui/EvaluatorDetailPage.tsx` | `NEW` | `~+110` | One evaluator: instruction, criteria, version, Edit and Delete. |
| `apps/web-frontend-ui/src/features/evaluators/ui/EvaluatorFormPage.tsx` | `NEW` | `~+220` | New and edit, with `StepBar` and `useBlocker`. |
| `apps/web-frontend-ui/src/features/evaluators/ui/EvaluatorTrialSection.tsx` | `NEW` | `~+130` | Try it: sample answers or a real answer, with the call count. |
| `apps/web-frontend-ui/src/features/evaluators/ui/AnswerPickerDrawer.tsx` | `NEW` | `~+120` | A level 3 drawer: experiment, question and contender. |
| `apps/web-frontend-ui/src/routes/prompts/evaluators/new.tsx` | `NEW` | `~+15` | Route of the new screen. |
| `apps/web-frontend-ui/src/routes/prompts/evaluators/$evaluatorId/index.tsx` | `NEW` | `~+15` | Route of the detail screen. |
| `apps/web-frontend-ui/src/routes/prompts/evaluators/$evaluatorId/edit.tsx` | `NEW` | `~+18` | Route of the edit screen. |
| `apps/web-frontend-ui/src/features/prompts/model/prompts-tabs.ts` | `NEW` | `+19` | The tab list and the search schema of the Prompts screen. |
| `apps/web-frontend-ui/src/features/prompts/ui/PromptsPage.tsx` | `EDIT` | `~+45 −10` | Underline tabs, the `evaluators` slot, the primary action per tab. |
| `apps/web-frontend-ui/src/features/prompts/index.ts` | `EDIT` | `~+2 −0` | Exports `promptsSearchSchema`. |
| `apps/web-frontend-ui/src/routes/prompts/index.tsx` | `EDIT` | `+9 −2` | Validates `?tab=`, prefetches evaluators, passes the slot. |
| `apps/web-frontend-ui/src/app/shell/sections.ts` | `EDIT` | `~+1 −1` | Prompts description: "Answer approaches and evaluators". |

## What the user sees

```text
/prompts?tab=evaluators
┌──────────────────────────────────────────────────────────────────────┐
│ [▤] Prompts                                      (+ New evaluator)   │  PageHeader, primary per tab
│ Evaluators 6 │ Built in 4 │ Saved 2                                  │  figure strip
│ Answer approaches   Evaluators                                       │  underline tabs, ?tab=
│                     ───────────                                      │
│ ┌ DataTable ───────────────────────────────────────────────────────┐ │
│ │ □ NAME ▲                    SOURCE     UPDATED                    │ │
│ │ ■ Concise ›                 Built in                              │ │  built-in: disabled box
│ │   The answer says what the question asks, with no filler.        │ │
│ │ □ Names the policy number › Saved      2026-12-10   ✎  🗑         │ │
│ └──────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘

/prompts/evaluators/new  (level 2)
← Prompts
[▤] New evaluator                       [Cancel] [✓ Save evaluator]       StepBar
Name             [Names the policy number          ]
Instruction      [Question: {{question}}                       ]
                 [Answer: {{answer}}                            ]
                 Insert: (question) (answer) (passages) (expected_answer) (category) (expected_sources)
Pass when        [The answer names the policy number from the passages.]
Fail when        [The answer names no policy number or a wrong one.   ]
──────────────────────────────────────────────────────────────────────
⚗ Try it                                     (▶ Try on 2 sample answers)   secondary
  ◉ Sample answers   ○ A real answer: Pick an answer →                     radio + drawer
  Good answer   92%   "The policy POL-221 covers …"
  Bad answer    11%   "You are covered."                 2 decision calls · $0.0004
```

## Steps

### Unit 9 — `feat(evaluators): add the evaluators feature api and model`

- [ ] **1. Create the feature folder.** Copy the shape of `features/prompts`: `api/`, `model/`, `ui/`, `index.ts`. Add the queries, the mutations and the type aliases.
    - *Done when* `useEvaluators()` returns the four built-ins from a running server.
- [ ] **2. Add the form model.** Create `evaluator-form.ts`. The limits mirror the server constants (name 120, description 500, instruction 4000, criterion 500). `readEvaluatorForm` rejects an unknown placeholder with the names of the valid ones.
    - *Done when* `readEvaluatorForm` returns `{ok: false}` for `{{questoin}}`.
- [ ] **3. Add the placeholder and trial models.** Create `evaluator-placeholders.ts` and `evaluator-trial.ts`. `trialCallCount` returns 2 for samples and 1 for a real answer.
    - *Done when* `withPlaceholderAt("ab", 1, "answer")` returns `a{{answer}}b` with the caret after the placeholder.

### Unit 10 — `feat(prompts): add the evaluators tab and screens`

- [ ] **4. Add the Prompts tabs.** Create `prompts-tabs.ts`. `PromptsPage` takes `search` and an `evaluators` slot and renders underline tabs. The primary action is New prompt on Answer approaches and New evaluator on Evaluators.
    - *Done when* `/prompts?tab=evaluators` opens on the Evaluators tab, and `/prompts` opens on Answer approaches.
- [ ] **5. Add the Evaluators table.** `EvaluatorsTab` is a `DataTable` with Name, Source and Updated. Only saved rows are selectable, with Edit (`IconButton`) and Delete (`ConfirmButton tone="danger"`). A built-in row shows the reason it can not be selected.
    - *Done when* a bulk delete calls `POST /evaluators/batch-delete` once and names each failure.
- [ ] **6. Add the detail and form screens.** Add the three routes under `routes/prompts/evaluators/`. The detail shows the instruction, the criteria and the version. The form is one screen for new and edit, with `StepBar`, `useBlocker` and variable chips that insert at the caret.
    - *Done when* Save on a new evaluator returns to the detail screen, and Back returns to `/prompts?tab=evaluators`.

> [!WARNING]
> Keep the `prompts` feature free of imports from `evaluators`. The route passes `EvaluatorsTab` in as a slot, so the feature order stays `prompts → evaluators → experiments`.

### Unit 11 — `feat(evaluators): try an evaluator before save`

- [ ] **7. Add the trial region.** `EvaluatorTrialSection` sits under the form as an unframed `Section`. A radio picks "Sample answers" or "A real answer". The `secondary` button names the call count before the click.
    - *Done when* a trial on samples shows two rows, each with a percentage, and the total cost.
- [ ] **8. Add the answer picker.** "Pick an answer" opens `AnswerPickerDrawer` (level 3): an experiment `Select`, then a question `Select`, then a contender `Select`. Its `primary` footer action closes it and sets the target.
    - *Done when* a trial on a real answer shows the contender name as the row label.

> [!WARNING]
> Show a missing decision model as an inline `Alert` with a link to Models (`ArrowRightIcon` last). Do not hide the Try it region.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/routes/prompts/index.tsx`

```diff
--- a/apps/web-frontend-ui/src/routes/prompts/index.tsx
+++ b/apps/web-frontend-ui/src/routes/prompts/index.tsx
@@ -1,9 +1,16 @@
 import { createFileRoute } from "@tanstack/react-router";
-import { PromptsPage, promptsQueryOptions } from "@/features/prompts";
+import { EvaluatorsTab, evaluatorsQueryOptions } from "@/features/evaluators";
+import { PromptsPage, promptsQueryOptions, promptsSearchSchema } from "@/features/prompts";
 
 export const Route = createFileRoute("/prompts/")({
+	validateSearch: promptsSearchSchema,
 	loader: ({ context: { queryClient } }) => {
 		void queryClient.prefetchQuery(promptsQueryOptions());
+		void queryClient.prefetchQuery(evaluatorsQueryOptions());
 	},
-	component: PromptsPage,
+	component: PromptsRoute,
 });
+
+function PromptsRoute() {
+	return <PromptsPage search={Route.useSearch()} evaluators={<EvaluatorsTab />} />;
+}
```

### `apps/web-frontend-ui/src/features/prompts/model/prompts-tabs.ts` (new)

```diff
--- /dev/null
+++ b/apps/web-frontend-ui/src/features/prompts/model/prompts-tabs.ts
@@ -0,0 +1,19 @@
+import { z } from "zod";
+
+export const PROMPTS_TABS = ["approaches", "evaluators"] as const;
+
+export type PromptsTab = (typeof PROMPTS_TABS)[number];
+
+export const PROMPTS_TAB_TITLES: Record<PromptsTab, string> = {
+	approaches: "Answer approaches",
+	evaluators: "Evaluators",
+};
+
+export const promptsSearchSchema = z.object({
+	tab: z.enum(PROMPTS_TABS).optional().catch(undefined),
+});
+
+export type PromptsSearch = z.infer<typeof promptsSearchSchema>;
+
+export const activePromptsTab = (tab: PromptsTab | undefined): PromptsTab =>
+	tab ?? "approaches";
```

### `apps/web-frontend-ui/src/features/evaluators/model/evaluator-placeholders.ts` (new)

```diff
--- /dev/null
+++ b/apps/web-frontend-ui/src/features/evaluators/model/evaluator-placeholders.ts
@@ -0,0 +1,29 @@
+/** Mirrors PLACEHOLDER_PATTERN in rag_sdk/evaluation/evaluator_prompts.py. */
+const PLACEHOLDER_PATTERN = /\{\{\s*([a-z_]+)\s*\}\}/g;
+
+export const placeholdersOf = (instruction: string): string[] => [
+	...new Set(
+		Array.from(instruction.matchAll(PLACEHOLDER_PATTERN), (match) => match[1]),
+	),
+];
+
+export const unknownPlaceholders = (
+	instruction: string,
+	variableNames: readonly string[],
+): string[] =>
+	placeholdersOf(instruction).filter((name) => !variableNames.includes(name));
+
+export const placeholderOf = (name: string) => `{{${name}}}`;
+
+/** Inserts a placeholder at the caret, so a chip click keeps the text around it. */
+export function withPlaceholderAt(
+	instruction: string,
+	caret: number,
+	name: string,
+): { instruction: string; caret: number } {
+	const placeholder = placeholderOf(name);
+	return {
+		instruction: instruction.slice(0, caret) + placeholder + instruction.slice(caret),
+		caret: caret + placeholder.length,
+	};
+}
```

> [!DECISION]
> The variable names come from `GET /evaluators` (`EvaluatorList.variables`), not from a frontend copy. Only the placeholder pattern is mirrored, with a comment.

### UI checks

| Item | Rule | Role, rung or level |
|---|---|---|
| Prompts tabs | Earned containers | No frame: underline tabs. |
| Evaluators table | Earned containers | Data canvas (`DataTable`). |
| New prompt / New evaluator | Button ladder | `primary`, one per screen (changes with the tab). |
| Edit, Delete on a row | Button ladder | `IconButton`, `ConfirmButton tone="danger"`. |
| Try on N answers | Button ladder | `secondary`, the one action of the Try it region. |
| Variable chips | Earned containers | Controls (chips with `PlusIcon`). |
| Evaluator detail, form | Navigation levels | Level 2, `BackLink` to `/prompts?tab=evaluators`. |
| Answer picker | Navigation levels | Level 3 drawer, opened from a level 2 screen, opens nothing. |
| Scores in the trial | Predictability | Percentages, through `formatScore`. Coral only for a failed call. |
| Trial cost | Predictability | The call count shows on the button before the click. |
