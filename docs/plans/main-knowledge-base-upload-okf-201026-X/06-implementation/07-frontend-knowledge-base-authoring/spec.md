# Frontend Knowledge Base Authoring Implementation

## Overview

A `/knowledge-bases/new` wizard creates a knowledge base, or adds documents to one (`?knowledgeBaseId=`). It walks through four steps: name, drop files, watch progress, then review the generated OKF tree and validation report and publish or discard. Per-knowledge-base "Add documents" and "Delete" actions go on the existing Knowledge bases page. Everything lives in `features/knowledge-bases` and follows `project-architecture.md`.

## Files to Modify/Create

- `W/shared/api/schema.gen.ts` — regenerate it with `pnpm --filter web-frontend-ui generate:api`. Never edit it by hand.
- `W/shared/api/polling.ts` — add `"converting"`, `"composing"`, `"validating"` and `"publishing"` to `ACTIVE_STATUSES`.
- `W/features/knowledge-bases/model/knowledge-base-draft-types.ts` (new) — aliases: `KnowledgeBaseDraft`, `DraftStatus`, `DraftFileOutcome`, `DraftTreeEntry`, `ValidationFinding`, `DraftFileContent`, `KnowledgeBaseOrigin`, all as `components["schemas"][...]`.
- `W/features/knowledge-bases/model/knowledge-base-slug.ts` (new) — `knowledgeBaseIdFromName(name: string): string` mirrors the server's slug rule, with a comment naming `storage.py::KNOWLEDGE_BASE_ID_PATTERN`. Also `isValidKnowledgeBaseId(id: string): boolean`.
- `W/features/knowledge-bases/model/upload-limits.ts` (new):
  - constants `MAX_FILE_BYTES`, `MAX_FILES`, `MAX_TOTAL_BYTES`, mirroring the `Settings` defaults (say so in a comment)
  - `ACCEPTED_EXTENSIONS`, mirroring `S/conversion/formats.py::EXTENSION_FORMATS`
  - `checkUploadSelection(files: readonly File[]): { ok: true } | { ok: false; message: string }`
- `W/features/knowledge-bases/model/draft-tree.ts` (new) — `draftTreeOf(entries: DraftTreeEntry[]): DraftTreeNode[]`, a nested folder tree sorted with folders first and then by path. `DraftTreeNode` is a local view type, not a wire mirror, so it is allowed.
- `W/features/knowledge-bases/model/conversion-limitations.ts` (new) — `UPLOAD_LIMITATION_NOTE`, the static hint shown in the drop zone: "Images and scanned PDFs are not processed yet: text extraction (OCR) isn't supported." Also `draftStepOf(status: DraftStatus)`, which maps the status to a wizard step.
- `W/features/knowledge-bases/api/knowledge-base-draft-queries.ts` (new) — `knowledgeBaseDraftKeys`, built under `knowledgeBaseKeys.all` (`["knowledge-bases", "draft", id]` and `["knowledge-bases", "draft", id, "file", path]`), plus `draftQueryOptions(id)` and `draftFileQueryOptions(id, path)`.
- `W/features/knowledge-bases/api/knowledge-base-draft-mutations.ts` (new) — `useStartDraft`, `usePublishDraft`, `useDiscardDraft`, `useDeleteKnowledgeBase`.
- `W/features/knowledge-bases/api/knowledge-base-queries.ts` — extend `knowledgeBaseKeys` if the draft keys live in that factory (preferred: one factory per feature, rule 10).
- `W/features/knowledge-bases/ui/KnowledgeBaseCreatePage.tsx` (new) — the wizard page.
- `W/features/knowledge-bases/ui/DocumentDropZone.tsx` (new) — drag and drop plus a hidden `<input type="file" multiple accept=…>`.
- `W/features/knowledge-bases/ui/DraftProgress.tsx` (new) — a stepper: converting → composing → validating → ready.
- `W/features/knowledge-bases/ui/DraftFileOutcomes.tsx` (new) — a per-file table with `StatusPill` and the limitation or error text.
- `W/features/knowledge-bases/ui/DraftPreview.tsx` (new) — the tree on the left and the selected file's Markdown on the right, in a `<pre>` (no Markdown renderer dependency). Shows the layout badge.
- `W/features/knowledge-bases/ui/ValidationReport.tsx` (new) — findings grouped by severity, `validators_run`, and an "okflint not installed" note when it is missing.
- `W/features/knowledge-bases/ui/KnowledgeBaseActions.tsx` (new) — for `origin === "uploaded"`, a `<Link to="/knowledge-bases/new" search={{ knowledgeBaseId }}>Add documents</Link>` and a `ConfirmButton` delete.
- `W/features/knowledge-bases/ui/KnowledgeBasesPage.tsx` — add a `<Link to="/knowledge-bases/new">New knowledge base</Link>` in the page header and render `KnowledgeBaseActions` in the knowledge base list. The list is the step 1 checkbox area at about :408. If actions do not fit there, add a compact "Your knowledge bases" list above the form. Keep the diff minimal.
- `W/features/knowledge-bases/index.ts` — export `KnowledgeBaseCreatePage` and `draftQueryOptions`.
- `W/routes/knowledge-bases/new.tsx` (new) — a thin route.
- `apps/web-frontend-ui/project-architecture.md` — add `new.tsx` to the routes tree, and adjust the sentence "Knowledge bases have one screen…" to mention the authoring wizard route.

## Implementation Guidelines

Route (orientative, rule 5):

```tsx
const searchSchema = z.object({ knowledgeBaseId: z.string().optional() });
export const Route = createFileRoute("/knowledge-bases/new")({
  validateSearch: searchSchema,
  loader: ({ context: { queryClient } }) => { void queryClient.prefetchQuery(knowledgeBasesQueryOptions()); },
  component: function NewKnowledgeBaseRoute() {
    const { knowledgeBaseId } = Route.useSearch();
    return <KnowledgeBaseCreatePage knowledgeBaseId={knowledgeBaseId} />;
  },
});
```

Draft query with polling (rule 11):

```ts
export const draftQueryOptions = (knowledgeBaseId: string) => queryOptions({
  queryKey: knowledgeBaseKeys.draft(knowledgeBaseId),
  queryFn: async () => dataOf(await api.GET("/knowledge-bases/{knowledge_base_id}/draft",
    { params: { path: { knowledge_base_id: knowledgeBaseId } } })),
  refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
  retry: false,              // 404 = no draft; the page shows the upload step
});
```

Multipart mutation. openapi-fetch needs a `bodySerializer` for `FormData`:

```ts
export function useStartDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ knowledgeBaseId, title, files }: StartDraftInput) =>
      dataOf(await api.POST("/knowledge-bases/{knowledge_base_id}/draft", {
        params: { path: { knowledge_base_id: knowledgeBaseId } },
        body: { title, files },          // typed by the generated schema
        bodySerializer: (body) => {
          const form = new FormData();
          if (body.title) form.append("title", body.title);
          for (const file of body.files) form.append("files", file);
          return form;
        },
      })),
    onSuccess: (draft) => queryClient.setQueryData(knowledgeBaseKeys.draft(draft.knowledge_base_id), draft),
  });
}
```

Check what type openapi-typescript generates for `files: list[UploadFile]` (usually `string[]`, binary). If it does not accept `File`, convert once in the mutation with a comment that explains why. That mirrors the two documented parameter-body exceptions. If that needs a cast, add it to the list of documented exceptions in `project-architecture.md` rule 17 in the same change.

The other mutations:
- `usePublishDraft`: on settled, invalidate `knowledgeBaseKeys.all`. It returns the draft, and the page then navigates to `/knowledge-bases`.
- `useDiscardDraft`: removes the draft query and invalidates `knowledgeBaseKeys.all`.
- `useDeleteKnowledgeBase`: invalidates `knowledgeBaseKeys.all` and `["datasets"]`, because the delete removes dataset assignments. `knowledge-bases` comes before `datasets` in rule 4's order, so it cannot import `datasetKeys`. Use the literal root key, with a comment naming the datasets feature key factory.

Wizard state:
- The current step is derived from `draftQueryOptions` data through `draftStepOf(status)`. With no draft (404), the page is on the upload step.
- The name input and the selected files live in `useState`, which is ephemeral (rule 9).
- The selected preview file goes in the route search (`?file=`) only if it needs to be shareable; otherwise `useState`. Recommended: `useState` (YAGNI).

Upload step (create mode):
- A name input. A slug preview below it reads "id: `my_handbook`" and turns into an error when `isValidKnowledgeBaseId` fails or the id is already in `useKnowledgeBases()`.
- `DocumentDropZone`, with the selected-file list and sizes (`format.ts` helpers), and the `UPLOAD_LIMITATION_NOTE` hint.
- A submit button (`btn`, `aria-busy`) that runs `checkUploadSelection` first and shows `<Alert>` errors from `messageOf(error, …)`.

In add mode, the name input is replaced by the knowledge base id heading. The server does not expose how many originals exist, so `checkUploadSelection` checks only the new selection, and the server's 413 covers the rest. Drop the `existingCount` option from the signature.

Ready step:
- `DraftFileOutcomes`, `ValidationReport` and `DraftPreview`.
- Buttons: `Publish` (primary, disabled while findings contain an error, which cannot happen in `ready`, but keep the guard derived from data) and a `ConfirmButton` "Discard draft".

Failed step:
- `DraftFileOutcomes`, `ValidationReport`, the error `<Alert>`, and "Discard and start over" (`ConfirmButton`).

Styling: reuse `record-form`, `field`, `field-label`, `field-input`, `btn`, `btn-quiet`, `StatusPill` and `Alert`, plus the tokens from `shared/styles/tokens.css`. If the drop zone and tree need new classes, add them to the relevant `shared/styles/sections/*.css` (knowledge bases section). Do not add feature-scoped CSS files (rule 14). Load the `frontend-design` skill before writing UI.

## Dependencies

- Module 06 (endpoints, `KnowledgeBaseInfo.origin`), plus `pnpm generate:api`.
- Existing: `api` (`shared/api/client.ts`), `dataOf` / `messageOf`, `pollUntilTerminal`, `ConfirmButton`, `StatusPill`, `Alert`, `knowledgeBaseKeys`.

## Integration Notes

- The status strings must match `DraftStatus` exactly. `ready`, `published` and `failed` are terminal, so they stay out of `ACTIVE_STATUSES`.
- After publishing, the new knowledge base shows up in every consumer of `useKnowledgeBases` (playground, experiments, datasets) with `ingested=false`. The user builds an index from the existing form on `/knowledge-bases`. Navigate there with the new knowledge base preselected only if the page already supports a search param for that; otherwise plain navigation (no new behaviour).
