# Datasets Screen Implementation

## Overview

The per-knowledge-base dataset grouping (today `KnowledgeBaseDatasets`, slotted into the Knowledge Bases screen) moves to the Datasets screen.

## Files to Modify/Create

- `apps/web-frontend-ui/src/features/datasets/ui/DatasetsPage.tsx` — render `<KnowledgeBaseDatasets />` after `<DatasetList … />`.
- `apps/web-frontend-ui/src/features/datasets/ui/KnowledgeBaseDatasets.tsx` — retitle the section "By knowledge base"; hint "The datasets written for each knowledge base." (drop "Edit them in Datasets"); remove the trailing "Open Datasets" link block (lines 86-90), it now points at the page it lives on; heading per group uses the knowledge base display name instead of the raw id (see below).
- `apps/web-frontend-ui/src/features/datasets/index.ts` — remove the `KnowledgeBaseDatasets` export (line 13); it is now internal.

## Implementation Guidelines

- Name per group: `useKnowledgeBases().data` already gives `KnowledgeBaseInfo` (`name | null`). Use the `displayNameOf` export from `@/features/knowledge-bases` if it is exported; otherwise export it from `features/knowledge-bases/index.ts` (it already exists in the feature's model). Iterate `knowledgeBases.map((knowledgeBase) => …)` keyed by `knowledgeBase.id`.
- Keep `datasetsForKnowledgeBase`, its test, `.dataset-links`, `.dataset-link`, `.index-groups` CSS — still used.
- The "Generate a dataset" link per group keeps `search={{ knowledgeBaseId }}`.
- Consider rendering the section collapsed-by-default with `Collapsible` only if the page grows too long; default: always expanded (no new behaviour).

## Dependencies

`@/features/knowledge-bases` public API (already imported by this component).

## Integration Notes

Feature order stays `knowledge-bases → datasets`. The route `routes/datasets/index.tsx` needs no change unless it must prefetch `knowledgeBasesQueryOptions()` too: add `void queryClient.prefetchQuery(knowledgeBasesQueryOptions())` to its loader.
