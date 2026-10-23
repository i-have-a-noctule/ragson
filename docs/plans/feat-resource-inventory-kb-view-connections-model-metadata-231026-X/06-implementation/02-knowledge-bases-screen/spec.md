# Knowledge Bases Screen Implementation

## Overview

The Knowledge Bases screen only creates and manages knowledge bases: drop the Datasets slot, and add a **View** action per knowledge base that opens a right-side drawer with the bundle's file tree, the selected file's markdown, and last-ingestion stats.

## Files to Modify/Create

- `apps/web-frontend-ui/src/routes/knowledge-bases/index.tsx` — remove the `KnowledgeBaseDatasets` import (line 3), the slot comment (line 16) and the `KnowledgeBasesRoute` wrapper; use `component: KnowledgeBasesPage`.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBasesPage.tsx` — delete `KnowledgeBasesPageProps` (23-25), the `datasets` param (27), `{datasets}` (114) and the `ReactNode` import.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/BundleBrowser.tsx` (new) — the tree + file viewer extracted from `DraftPreview.tsx` (`TreeLevel`, `FILE_ICONS`, `ROOT_INDEX_PATH`, collapsed-path state, `bundleFileSections` rendering). Controlled by props; owns no query.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/DraftPreview.tsx` — render `BundleBrowser`, keeping `LAYOUT_LABELS` and `useDraftFile` here.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseContentsDrawer.tsx` (new) — Radix `Dialog` drawer, trigger is a quiet `Button` "View" with the `Eye` icon.
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseLane.tsx` — render `<KnowledgeBaseContentsDrawer knowledgeBase={knowledgeBase} />` first inside `.knowledge-base-actions` (line ~127), only when `knowledgeBase.documents > 0`.
- `apps/web-frontend-ui/src/features/knowledge-bases/api/knowledge-base-queries.ts` — add `knowledgeBaseKeys.files(id)`, `knowledgeBaseKeys.file(id, path)`, `knowledgeBaseKeys.status(id)` and `knowledgeBaseFilesQueryOptions`, `knowledgeBaseFileQueryOptions`, `knowledgeBaseStatusQueryOptions` + `use*` wrappers.
- `apps/web-frontend-ui/src/features/knowledge-bases/model/knowledge-base-types.ts` — alias `KnowledgeBaseStatus`, `IngestionReport`.
- `apps/web-frontend-ui/src/features/knowledge-bases/model/ingestion-summary.ts` (new) + `ingestion-summary.test.ts` — `describeIngestionReport(report: IngestionReport): { label: string; value: string }[]` (concepts, chunks, average chunk size, graph edges, embedding model, chunker, ingested at).
- `apps/web-frontend-ui/project-architecture.md` — rule 4's slot example names `<KnowledgeBasesPage datasets={<KnowledgeBaseDatasets />} />`; replace it with a generic phrasing (the slot pattern rule stays, no current instance needed).

## Implementation Guidelines

Drawer anatomy: copy `ChunkingPreviewDrawer.tsx:29-82` (uncontrolled `DialogPrimitive.Root` + `Trigger asChild`), classes `.drawer`, `.drawer-panel`, `.drawer-head`, `.drawer-body scroll-visible`.

Orientative:

```tsx
export function KnowledgeBaseContentsDrawer({ knowledgeBase }: { knowledgeBase: KnowledgeBaseInfo }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button type="button" variant="quiet"><Eye size={14} aria-hidden="true" />View</Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="drawer-backdrop" />
        <DialogPrimitive.Content className="drawer">
          ...<DialogPrimitive.Title className="drawer-title">{displayNameOf(knowledgeBase)}</DialogPrimitive.Title>
          {isOpen && <KnowledgeBaseContents knowledgeBaseId={knowledgeBase.id} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
```

- `KnowledgeBaseContents` (same file) runs `useKnowledgeBaseFiles(id)` and `useKnowledgeBaseStatus(id)`; selected path is `useState(ROOT_INDEX_PATH)` falling back to the first entry; it calls `useKnowledgeBaseFile(id, selectedPath)` and passes `{ entries, selectedPath, onSelect, file }` to `BundleBrowser`.
- `BundleBrowser` props: `entries: readonly DraftTreeEntry[]`, `selectedPath: string`, `onSelect(path)`, `file: { status: "pending" | "error" | "success"; content?: string; errorMessage?: string; onRetry?(): void }`. Keep the existing tree CSS classes (`bundle-tree-*`).
- Stats: a compact `<dl>` from `describeIngestionReport(status.last_report)` above the browser; when `last_report` is null show `<p className="hint">Not indexed yet.</p>`.
- Loading/error: skeletons + `Alert` with "Try again" (pattern in `KnowledgeBaseDatasets.tsx:29-41`).
- File queries: `staleTime: Number.POSITIVE_INFINITY` is wrong here (files change on re-upload); use defaults and invalidate `knowledgeBaseKeys.all` (already done by KB mutations).
- Large bundles: tree is already a scrollable list; add `scroll-visible` and a max height on the tree column (rule 19).
- Keys come from `entry.path`, never indexes.

## Dependencies

Module 01 endpoints and regenerated `schema.gen.ts`. `lucide-react` `Eye` icon (already a dependency).

## Integration Notes

- Rule 4 order is unchanged (`knowledge-bases → datasets`); removing the slot leaves `knowledge-bases` with no datasets import.
- `KnowledgeBaseDatasets` moves to the Datasets screen in module 03, so do not delete it here.
