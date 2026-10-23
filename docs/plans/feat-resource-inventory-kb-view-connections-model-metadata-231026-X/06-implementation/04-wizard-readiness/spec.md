# Wizard Readiness Implementation

## Overview

Every knowledge-base form disables its primary action until its required input is complete, and shows the first missing requirement as a live hint linked by `aria-describedby`. Covers the five creation steps plus `IndexBuildForm` (re-index) and `KnowledgeBaseDetailsForm`.

## Files to Modify/Create

- `apps/web-frontend-ui/src/features/knowledge-bases/model/step-readiness.ts` (new) + `step-readiness.test.ts` — pure readiness functions.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/ReadinessHint.tsx` (new) — `<p className="hint" id={id} aria-live="polite">{reason}</p>`, renders nothing when ready.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseCreatePage.tsx` — compute `sourceReadiness` / `organiseReadiness` and pass them to the steps; `continueFromSource` / `continueFromOrganise` drop the pre-submit checks that readiness now covers (lines 143-149, 157) and keep only the server-error `setFailureMessage` paths.
- `ui/SourceStep.tsx` — primary (`:66-74`) gets `disabled={isBusy || !readiness.ready}` + `aria-describedby`.
- `ui/OrganiseStep.tsx` — primary (`:146-154`) same.
- `ui/ChunkingStep.tsx` — primary (`:74-77`) disabled when `readChunkingDraft(...)` is not ok; the field-level `invalidKey` marking stays, but becomes live (no longer gated by `hasEditedSinceCheck` after a submit) so the user sees which field blocks the button.
- `ui/IndexStep.tsx` — primary (`:130-138`) disabled when `embedding && !chosenEmbedding`; delete the submit-time message at `:88-93`.
- `ui/IndexBuildForm.tsx` — primary (`:124-132`) disabled by chunking + embedding readiness; drop the matching submit-time checks (`:64-77`).
- `ui/KnowledgeBaseDetailsForm.tsx` — primary (`:95-103`) disabled when the trimmed name is empty; drop the submit-time "Name the knowledge base first." branch (`:40-43`).
- `ui/DraftReview.tsx` — already correct (`:125`, `:138-146`); switch its hint to `ReadinessHint` for consistency only if trivial, otherwise leave it.

## Implementation Guidelines

```ts
// model/step-readiness.ts (orientative)
export type Readiness = { ready: true } | { ready: false; reason: string };
export const READY: Readiness = { ready: true };

export function sourceReadiness(input: {
  setup: CreationSetup; isAddingToExisting: boolean; idProblem: string | null;
}): Readiness {
  if (!input.isAddingToExisting && !input.setup.name.trim()) return { ready: false, reason: NAME_FIRST_MESSAGE };
  if (input.idProblem) return { ready: false, reason: input.idProblem };
  const selection = input.setup.source === "documents"
    ? checkUploadSelection(input.setup.documents)
    : checkBundleSelection(input.setup.bundle);
  return selection.ok ? READY : { ready: false, reason: selection.message };
}

export function organiseReadiness(composer: OfferedComposer | null): Readiness;   // CHOOSE_ORGANISER_MESSAGE
export function chunkingReadiness(draft: ChunkingDraft): Readiness;                // draft.ok ? READY : draft.message
export function embeddingReadiness(embedding: ProviderSelection | null): Readiness; // connection chosen + blank model
export function detailsReadiness(name: string): Readiness;
```

- Move `NAME_FIRST_MESSAGE` and `CHOOSE_ORGANISER_MESSAGE` from `KnowledgeBaseCreatePage.tsx:36-37` into `step-readiness.ts`.
- Reason copy names the missing thing and the fix, e.g. "Add at least one document.", "Choose how to organise the documents.", "Pick an embedding model or set Embedding back to Server default.".
- Button wiring (pattern from `ChunkingPreviewDrawer.tsx:31-50` / `ExperimentForm.tsx:166-176`):

```tsx
const hintId = useId();
<Button type="submit" variant="primary"
  disabled={isBusy || !readiness.ready}
  aria-describedby={readiness.ready ? undefined : hintId}>…</Button>
<ReadinessHint id={hintId} readiness={readiness} />
```

- `ReadinessHint` sits inside the `StepBar` actions, left of Back, so it stays pinned with the button (rule 19).
- Busy states keep priority: while `isBusy`, no readiness hint (the button label already says "Uploading"/"Starting build").
- Implicit submit by Enter is blocked by the browser when the default button is disabled, so no extra guard is needed in `onSubmit`.

Tests (`step-readiness.test.ts`, flat `test(...)`, Vitest): one test per reason per function plus the ready case; for `sourceReadiness` cover adding-to-existing (name not required), duplicate id, and bundle source.

## Dependencies

Existing: `checkUploadSelection` (`model/upload-limits.ts:69`), `checkBundleSelection` (`model/bundle-selection.ts:33`), `readChunkingDraft` (`model/chunking-draft.ts:66`), `newKnowledgeBaseIdProblem` (`model/knowledge-base-slug.ts:22`). `ProviderSelection` from `@/features/providers`.

## Integration Notes

- No backend change.
- `UploadSelectionCheck` and `ChunkingDraft` keep their `{ ok, message }` shapes; readiness adapts them, it does not replace them (the readers still build the request).
