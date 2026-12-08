# Storage section for the lexical store

| | |
|---|---|
| **What changes** | The Storage screen shows a fourth section, Lexical store, with its active store and a Choose link. |
| **Who notices** | The admin on Storage, the store chooser, the connection forms and the health text. |
| **Files** | 0 new · 11 edited · 0 deleted |
| **Depends on** | [Lexical store infrastructure kind](../03-lexical-store-kind/spec.md) |

## Today → Proposed

**Today.** Storage has three sections. The top bar health names three stores.

**Proposed.** A Lexical store section follows Graph store. The section shows the active FTS5 connection with the SQLite logo, and its switch applies directly.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+12 −2` | Regenerated with `pnpm generate:api`. |
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-catalog.ts` | `EDIT` | `+2` | `INFRASTRUCTURE_KINDS` and `KIND_LABELS`. |
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts` | `EDIT` | `+4` | `KIND_CONTENTS` and `EMPTY_KIND_NOTES`. |
| `apps/web-frontend-ui/src/features/infrastructure/model/storage-logos.ts` | `EDIT` | `~+1` | `sqlite_fts5` reuses the SQLite mark. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx` | `EDIT` | `~+2 −1` | `KIND_ICONS.lexical_store = TextSearch`. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/ConnectionControls.tsx` | `EDIT` | `~+2 −2` | The reindex hint reads `change.reindex_started`. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructurePage.tsx` | `EDIT` | `~+1 −1` | The page header names four stores. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructureConnectionFormPage.tsx` | `EDIT` | `~+1 −1` | The form description names a lexical store. |
| `apps/web-frontend-ui/src/app/shell/sections.ts` | `EDIT` | `~+1 −1` | Storage description: "Vector, lexical & graph stores". |
| `apps/web-frontend-ui/src/features/health/model/backend-health.ts` | `EDIT` | `~+3` | `isRagBackendHealth` and `describeHealth` know `lexical_store`. |
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.test.ts` | `EDIT` | `~+2 −1` | The bay destructuring gets a fourth bay, so the suite compiles. |

## What the user sees

```text
BEFORE                                   AFTER
┌─ Storage ──────────────────────┐       ┌─ Storage ──────────────────────┐
│ ▣ Vector store    Chroma       │       │ ▣ Vector store    Chroma       │
│ ─────────────────────────────  │       │ ─────────────────────────────  │
│ ▣ Database        SQLite       │       │ ▣ Database        SQLite       │
│ ─────────────────────────────  │       │ ─────────────────────────────  │
│ ▣ Graph store     (none) + Add │       │ ▣ Graph store     (none) + Add │
└────────────────────────────────┘       │ ─────────────────────────────  │
                                         │ ⌕ Lexical store   SQLite FTS5  │
                                         │   Choose →                     │
                                         └────────────────────────────────┘
Three sections                           A fourth section, unframed, like the others
```

## Steps

### Unit 1 — `feat(web): show the lexical store on the storage screen`

- [x] **1. Regenerate the wire types.** Run `pnpm generate:api` from the repo root.
    - *Done when* `schema.gen.ts` lists `lexical_store` and `sqlite_fts5`.
- [x] **2. Fill every kind map.** Add the kind to `INFRASTRUCTURE_KINDS`, `KIND_LABELS`, `KIND_CONTENTS`, `EMPTY_KIND_NOTES` and `KIND_ICONS`.
    - *Done when* `pnpm --filter web-frontend-ui exec tsc --noEmit` passes.
- [x] **3. Add the logo and copy.** Map `sqlite_fts5` to the SQLite mark. Update the four sentences that name the kinds.
    - *Done when* the Storage screen shows four sections with icons and logos.
- [x] **4. Follow the renamed reindex field.** Read `change.reindex_started` in `useActiveConnectionChange`.
    - *Done when* a lexical switch shows the reindex hint.
- [x] **5. Report the store in health.** Add `lexical_store` to the type guard and to `describeHealth` as "Lexical store".
    - *Done when* the top bar health text names an unreachable lexical store.

> [!WARNING]
> Do not add a branch to `MakeActiveButton`. The user chose a direct switch, and the default branch already applies it.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-catalog.ts`

```diff
--- a/apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-catalog.ts
+++ b/apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-catalog.ts
@@ -9,11 +9,13 @@
 export const INFRASTRUCTURE_KINDS: readonly InfrastructureKind[] = [
 	"vector_store",
 	"database",
 	"graph_store",
+	"lexical_store",
 ];
 
 export const KIND_LABELS: Readonly<Record<InfrastructureKind, string>> = {
 	vector_store: "Vector store",
 	database: "App database",
 	graph_store: "Graph store",
+	lexical_store: "Lexical store",
 };
```

### `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts`

```diff
@@ -37,6 +37,8 @@
 const KIND_CONTENTS: Readonly<Record<InfrastructureKind, string>> = {
 	...
+	lexical_store:
+		"Holds the keyword index that BM25 searches. Every ingest writes to it.",
 };
@@ -44,6 +46,8 @@
 const EMPTY_KIND_NOTES: Readonly<Record<InfrastructureKind, string>> = {
 	...
+	lexical_store: "Add a lexical store so hybrid search can match keywords.",
 };
```

> [!DECISION]
> `TextSearch` from lucide is the kind icon. It is not used by another kind, and it reads as keyword search.

UI checks (CLAUDE.md):
- **Earned containers**: no new frame. The section is the unframed `Section` that `StorageSlot` already renders.
- **Button ladder**: no new button. The section reuses the existing `text` Choose link and `secondary` empty-state action.
- **Navigation levels**: no new screen, drawer or dialog. The chooser stays the level 2 screen `/infrastructure/stores/$kind`.
