# Web UI: creation, Files tab and index builder

| | |
|---|---|
| **What changes** | The wizard says that files stay as uploaded. The Files tab browses the originals with a preview and a download. The table strategy moves to the index builder. |
| **Who notices** | The user who creates a knowledge base, reads its files or builds an index. |
| **Files** | 1 new · 14 edited · 0 deleted |
| **Depends on** | [Server: drafts, publishing, files and import](../03-server-drafts-and-publishing/spec.md), [Index build](../04-tables-and-parse-at-index-build/spec.md) |

## Today → Proposed

**Today.** The Organise step asks the organiser and the table strategy. The review and the Files tab show the generated concept files. The index builder has no table choice.

**Proposed.** The Organise step asks only the organiser. The review and the Files tab show a tree of the originals. A selected file shows its metadata, its parsed preview and a Download original action. The index builder and the Chunking step ask the Tables strategy.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+60 −20` | `pnpm generate:api`. Never by hand. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/OrganiseStep.tsx` | `EDIT` | `~+6 −60` | Removes the Tables fieldset. New copy: files stay as uploaded. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseCreatePage.tsx` | `EDIT` | `~+2 −12` | `CreationSetup` loses `tabularStrategy`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/upload-limits.ts` | `EDIT` | `~+1 −3` | `uploadFormData` drops `tabular_strategy`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/organisers.ts` | `EDIT` | `~+6 −6` | Organiser copy: folders and metadata, never a change to a file. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/file-routes.ts` | `EDIT` | `~+4 −4` | `DOCUMENTS_COPY`: kept as uploaded, parsed for preview and indexes. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/draft-tree.ts` | `EDIT` | `~+8 −4` | Builds folders from asset entries. `ROOT_INDEX_PATH` stays the first selection. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/BundleBrowser.tsx` | `EDIT` | `~+45 −15` | Asset view: metadata facts, summary, Download original, parsed preview. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/asset-file-view.ts` | `NEW` | `~+40` | `assetFileView(content)`: splits the metadata into facts, summary and related links. Pure. |
| `apps/web-frontend-ui/src/features/knowledge-bases/api/knowledge-base-queries.ts` | `EDIT` | `~+6` | `knowledgeBaseOriginalUrl`, `draftOriginalUrl` path builders. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/DraftReview.tsx` | `EDIT` | `~+4 −8` | No table strategy. Duplicate warnings show in `ValidationReport`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseFilesTab.tsx` | `EDIT` | `~+3 −3` | New source note text. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStep.tsx` | `EDIT` | `~+20 −8` | Tables choice as a `Select`, shown when the knowledge base has a spreadsheet. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx` | `EDIT` | `~+20` | Same Tables choice. Sends `chunking.tabular_strategy`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts` | `EDIT` | `~+3 −3` | Adds `writing`. `INDEX_BUILD_STEPS` adds `converting` and `profiling_tables`. Removes `segmenting`, `assembling`. |

## What the user sees

```text
BEFORE: Organise step                     AFTER: Organise step
┌──────────────────────────────────┐      ┌──────────────────────────────────┐
│ Who should organise 3 documents  │      │ Who should organise 3 files?     │
│ into concepts?                   │      │ Your files stay as you uploaded  │
│ (•) Agentic  ( ) Local clustering│      │ them. The organiser picks a      │
│ Tables: (•) Table profiles + SQL │      │ folder and writes metadata.      │
│         ( ) Rows as text         │      │ (•) Agentic  ( ) Local clustering│
│ [Back]        [Build the bundle] │      │ [Back]        [Build the bundle] │
└──────────────────────────────────┘      └──────────────────────────────────┘

AFTER: Files tab, one file selected
┌──────────────┬──────────────────────────────────────────────┐
│ ▾ finance    │ Budget 2026            [⤓ Download original] │
│   budget…xlsx│ reference · xlsx · 48 KB · finance, budget   │
│ ▾ hr         │ The sheet lists the 2026 budget of each ...  │
│   handbook…  │ Related: → Expense policy                    │
│ index.md     │ ──────────────── Preview ─────────────────── │
│ log.md       │ | Department | Jan | Feb | ...               │
└──────────────┴──────────────────────────────────────────────┘
```

## Steps

### Unit 11 — `feat(web): show knowledge base files as originals with a preview`

- [ ] **1. Regenerate the API types.** Run `pnpm --filter web-frontend-ui generate:api` after modules 3 and 4.
    - *Done when* `make check-api-contract` passes.
- [ ] **2. Remove the table strategy from creation.** Remove the Tables fieldset, the `tabularStrategy` setup field and the form field. Update the copy of the organisers and of the documents route.
    - *Done when* `pnpm test` passes for `upload-limits.test.ts` and `step-readiness`.
- [ ] **3. Build the asset view model.** `assetFileView` splits the metadata file into facts, summary and related links. Add a test next to it.
    - *Done when* `asset-file-view.test.ts` passes for a file with and without a summary.
- [ ] **4. Show an asset in `BundleBrowser`.** Show the facts, the summary, the Related links, a Download original link and the parsed preview. An image says that it has no preview.
    - *Done when* the Files tab of a rebuilt knowledge base shows `handbook.pdf` with its preview, in the browser.

### Unit 12 — `feat(web): choose the table strategy when building an index`

- [ ] **5. Add the Tables choice.** `ChunkingStep` and `IndexBuildForm` show a `Select` with the `TABULAR_STRATEGY_COPY` entries, when the knowledge base has a spreadsheet. The default comes from `GET /knowledge-bases/file-handling`.
    - *Done when* a build with Rows as text creates an index whose id ends in `-rows`.
- [ ] **6. Update the progress labels.** Add `writing: "Writing the knowledge base"`. Add `converting` and `profiling_tables` to the index build steps.
    - *Done when* the index build bar reaches 100% with a spreadsheet in the knowledge base.

## UI checks

- **Earned containers.** No frame is added. The asset view sits in the existing bundle browser canvas (data canvas). The preview is a code block (data canvas). Facts and summary are unframed.
- **Button weight ladder.** Download original is a `Button variant="text"` with `Download` first (an item action). The Tables choice is a `Select` (a control). No new `primary` or `secondary` button.
- **Navigation levels.** No screen, drawer or dialog is added. The Files tab stays a tab of the level 2 details screen. The index builder stays level 2.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/web-frontend-ui/src/features/knowledge-bases/ui/BundleBrowser.tsx`

```tsx
{selected.kind === "asset" ? (
	<>
		<header className="bundle-file-head">
			<h3>{view.title}</h3>
			<Button asChild variant="text">
				<a href={originalUrl} download>
					<Download aria-hidden /> Download original
				</a>
			</Button>
		</header>
		<AssetFacts facts={view.facts} />
		{view.summary ? <p className="bundle-file-summary">{view.summary}</p> : null}
		<RelatedLinks links={view.related} onOpen={onSelect} />
		{file.preview === null ? (
			<p className="hint">This file has no text preview. It is kept, but no index reads it.</p>
		) : (
			<MarkdownPreview text={file.preview} />
		)}
	</>
) : (
	<MarkdownFile content={file.content} />
)}
```

> [!DECISION]
> Download is a plain link to the `.../original` endpoint, not a fetch. The browser keeps the session cookie on the same origin through the Vite proxy, and it streams large files.

## Contracts

```ts
// model/asset-file-view.ts
export interface AssetFileView {
	title: string;
	facts: { label: string; value: string }[]; // type, format, size, tags
	summary: string | null;
	related: { title: string; path: string }[]; // paths of originals
}
export function assetFileView(content: DraftFileContent, entry: DraftTreeEntry): AssetFileView;
```
