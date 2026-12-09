# Web: provider batch step in the index build progress

| | |
|---|---|
| **What changes** | The index build progress shows "Waiting for the provider batch" while the provider embeds the chunks. |
| **Who notices** | Users who build an index on the index builder screen or the Indexes tab. |
| **Files** | 0 new · 2 edited · 0 deleted |
| **Depends on** | [SDK ingestion](../03-sdk-ingestion/spec.md) (step name `embedding_batch`) |

## Today → Proposed

**Today.** A batch wait would show "Embedding chunks · 0 / N" for hours, with no explanation.

**Proposed.** The bar shows the `embedding_batch` step with the provider counts, then the usual "Embedding chunks" step while the vectors are stored.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts` | `EDIT` | `~+3 −1` | Label `embedding_batch`; add it to `INDEX_BUILD_STEPS` before `embedding`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/progress-messages.ts` | `EDIT` | `~+4` | Rotating messages for the batch wait. |

## What the user sees

```text
BEFORE                                   AFTER
◐ Building                               ◐ Building
Embedding chunks · 0 / 4,812 · 0%        Waiting for the provider batch · 1,900 / 4,812
(for hours, no change)                   "The provider embeds at half price. This can take hours."
```

## Steps

### Unit 8 — `feat(web): show the provider batch wait in the index build progress`

- [ ] **1. Add the step label.** Map `embedding_batch` to "Waiting for the provider batch". Insert the step in `INDEX_BUILD_STEPS` between `chunking` and `embedding`.
    - *Done when* `indexBuildPercent` gives the new step its share.
- [ ] **2. Add the messages.** Add two or three rotating messages that say the provider embeds the chunks at a lower price and that the wait can be long.
    - *Done when* the copy has no em-dash and no invented number.

> [!WARNING]
> Keep the step name equal to `INGESTION_STEP_EMBEDDING_BATCH`. It is a wire contract with the SDK.

## Changes

### `apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts`

```diff
--- a/apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts
+++ b/apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts
@@ PROGRESS_STEP_LABELS
+  embedding_batch: "Waiting for the provider batch",
   embedding: "Embedding chunks",
@@ INDEX_BUILD_STEPS
-  ["converting", "profiling_tables", "chunking", "embedding", "linking"]
+  ["converting", "profiling_tables", "chunking", "embedding_batch", "embedding", "linking"]
```

> [!DECISION]
> No new screen, frame or button. The existing `IndexBuildProgress` renders the step, so the UI checks of DESIGN.md do not change.
