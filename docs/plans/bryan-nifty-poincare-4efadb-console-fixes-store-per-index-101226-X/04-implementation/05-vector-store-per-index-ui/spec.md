# Vector store per index (UI)

| | |
|---|---|
| **What changes** | The index builder asks for the vector store. Index screens and experiments show the store of each index. |
| **Who notices** | Users who build indexes and compare contenders. |
| **Files** | 3 new · 14 edited · 2 moved |
| **Depends on** | [Vector store per index (server)](../04-vector-store-per-index-server/spec.md) |

## Today → Proposed

**Today.** "Where it goes" means only "add a new index" or "replace the default index". Nothing tells the user that a second vector store is possible.

**Proposed.** Step 3 of the index builder has a "Vector store" Select. With one store connected, a notice explains the comparison and offers Add connection and Copy prompt. The Indexes table, the contender index picker and the experiment Setup show the store.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/ui/CopyPromptButton.tsx` | `NEW` (moved) | `~+25` | Moved from `features/mcp/ui`, second use. |
| `apps/web-frontend-ui/src/shared/hooks/useCopyText.ts` | `NEW` (moved) | `~+30` | Moved from `features/mcp/ui`. |
| `apps/web-frontend-ui/src/features/mcp/ui/{CopyPromptButton.tsx,useCopyText.ts}` | `DELETE` | `~−55` | Imports point to `shared`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/vector-store-setup-prompt.ts` | `NEW` | `~+30` | The prompt text for a coding agent. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/VectorStorePicker.tsx` | `NEW` | `~+80` | Select of vector store connections, and the one-store notice. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx` | `EDIT` | `+14 −2` | Renders the picker; sends `vector_store_connection_id`; "Replace the default" needs the default store. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/step-readiness.ts` | `EDIT` | `~+8` | `vectorStoreReadiness`, with a test. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/index-catalog.ts` | `EDIT` | `~+6 −2` | `indexRowKey` and `canMakeDefault` include the store. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseIndexesTab.tsx` | `EDIT` | `~+25 −4` | "Vector store" column with `BrandLogo`; notice for a skipped failing store. |
| `apps/web-frontend-ui/src/features/knowledge-bases/api/knowledge-base-mutations.ts` | `EDIT` | `~+6 −3` | Delete sends index references with the store. |
| `apps/web-frontend-ui/src/features/infrastructure/index.ts` | `EDIT` | `~+2` | Exports `vectorStoreConnectionsOf` for the picker. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/DatabaseSwitchDrawer.tsx` and `ConnectionControls.tsx` | `EDIT` | `~+8 −4` | The vector store switch says indexes stay where they are. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-index.ts` | `EDIT` | `+12 −4` | The choice value holds the store; the label adds the store name. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts` | `EDIT` | `~+10 −2` | `contenderName` adds the store when it is the only difference. |
| `apps/web-frontend-ui/src/features/experiments/model/experiment-requests.ts` | `EDIT` | `~+3` | Sends `vector_store_connection_id`. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-setup.ts` | `EDIT` | `~+10` | "Vector store" row in the Index group. |
| `apps/web-frontend-ui/src/features/experiments/model/*.test.ts` | `EDIT` | `~+60` | Tests for the three model changes. |

## What the user sees

```text
INDEX BUILDER · step 3 "Embedding and where it goes"
  Where it goes   ( + Add as a new index ) ( ⇄ Replace the default index )
  Vector store    [ ◆ Qdrant (env) · default            ▾ ]
  ┌ ⓘ Compare vector stores ─────────────────────────────────────────────┐
  │ Build the same index in a second vector store, then put both in one  │
  │ experiment to compare latency.                                       │
  │ + Add connection →        ⧉ Copy prompt for your coding agent         │
  └──────────────────────────────────────────────────────────────────────┘
  Embedding       [ server default ▾ ]

INDEXES TAB
INDEX     EMBEDDING                         VECTOR STORE      STATUS   CHUNKS
default   cohere/embed-5-fast [current]     ◆ Qdrant (env)    Ready    61
recursive-800-100 cohere/embed-5-fast      ▲ pgvector local  Ready    61
```

The notice shows only when one vector store connection works. With two or more, only the Select shows.

## Steps

### Unit 1 — `refactor(web): move the copy prompt button to shared ui`

- [ ] **1. Move the copy components.** Move `CopyPromptButton` to `shared/ui` and `useCopyText` to `shared/hooks`. Update the MCP imports.
    - *Done when* `pnpm check` passes and the MCP screen copies a prompt.

### Unit 2 — `feat(knowledge-bases): choose the vector store of a new index`

- [ ] **2. Add the prompt text.** Write `VECTOR_STORE_SETUP_PROMPT` in `model/vector-store-setup-prompt.ts`.
    - *Done when* the constant names the three compose profiles and the `.env` variables.
- [ ] **3. Add the picker.** `VectorStorePicker` lists working vector store connections with `BrandLogo`, the active one first with a "default" tag. A single working store shows the notice.
    - *Done when* the index builder shows the notice with one store and the Select with two.
- [ ] **4. Send the store.** `IndexBuildForm` sends `vector_store_connection_id`. "Replace the default index" is disabled for a store that is not the default, with a hint.
    - *Done when* a build into pgvector shows in the Indexes tab with "pgvector local".

> [!WARNING]
> Use "Add connection" as a `text` link with `ArrowRight` to `/infrastructure/connections/new?kind=vector_store`. The notice sits inside a level 2 screen, so it must not open a drawer.

### Unit 3 — `feat(knowledge-bases): show the vector store of each index`

- [ ] **5. Add the Vector store column.** Show the store name with its logo. Key rows and selections with the store.
    - *Done when* the same index in two stores shows two rows with distinct keys.
- [ ] **6. Name a skipped store.** If a vector store connection is failing, show `Alert tone="notice"`: "Indexes in <name> are not listed: <name> is failing." with a link to the connection.
    - *Done when* a stopped Chroma container gives the notice, not an error.
- [ ] **7. Change the switch copy.** For the vector store kind, the switch drawer says new indexes go to the new store and existing indexes stay.
    - *Done when* the drawer no longer says that every knowledge base re-indexes.

### Unit 4 — `feat(experiments): pick and show the vector store of a contender index`

- [ ] **8. Add the store to the index choice.** `ContenderIndexChoice` gets `vectorStoreConnectionId` and `vectorStoreName`. The label is `index · model · store`.
    - *Done when* the contender picker lists the same index twice, one per store.
- [ ] **9. Name and send.** `contenderName` adds the store name when two contenders differ only by store. The request sends `vector_store_connection_id`.
    - *Done when* two contenders read "Simple · Qdrant" and "Simple · pgvector".
- [ ] **10. Show it in Setup.** Add a "Vector store" row in the Index group of `contender-setup.ts`. An old experiment shows "Not recorded".
    - *Done when* the Setup tab marks the store row violet on the contender that differs.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx
+++ b/apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx
@@ -246,8 +246,20 @@ export function IndexBuildForm(
-						<p className="hint">{TARGET_HINTS[target]}</p>
+						<p className="hint">
+							{target === "replace" && !vectorStore.isDefault
+								? REPLACE_NEEDS_DEFAULT_STORE_HINT
+								: TARGET_HINTS[target]}
+						</p>
 					</>
 				)}
+				<VectorStorePicker
+					connections={vectorStoreConnections}
+					value={vectorStore.connectionId}
+					onValueChange={setVectorStoreConnectionId}
+				/>
 				<EmbeddingPicker
 					providers={providers}
 					selection={embedding}
 					onSelectionChange={setEmbedding}
 				/>
@@ -300,3 +312,4 @@ export function IndexBuildForm(
 				chunking,
 				replace_default: target === "replace",
 				embedding,
+				vector_store_connection_id: vectorStore.connectionId,
```

### `apps/web-frontend-ui/src/features/knowledge-bases/model/vector-store-setup-prompt.ts` (new)

```ts
export const VECTOR_STORE_SETUP_PROMPT = `Add a second local vector store to this Ragson project so I can compare indexes across vector databases.
1. Ask me which one to add: Chroma, Weaviate or pgvector.
2. Start it with its docker compose profile (chroma, weaviate or postgres) in docker-compose.yml.
3. Set its variables in .env, as .env.example shows (CHROMA_HOST and CHROMA_PORT, WEAVIATE_URL, or PGVECTOR_DATABASE_URL).
4. Check that the service answers, then restart the Ragson server.
5. Tell me to open Storage, where the new connection shows as "From environment".`;
```

> [!DECISION]
> The prompt lives in `knowledge-bases/model` because only the index builder shows it. It moves to `shared` on a second use.

### `apps/web-frontend-ui/src/features/experiments/model/contender-index.ts`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/model/contender-index.ts
+++ b/apps/web-frontend-ui/src/features/experiments/model/contender-index.ts
@@ -60,10 +60,18 @@ export function contenderIndexChoices(
 	const choices = indexes.flatMap((index) =>
 		index.status === "ready" && index.embedding_model
 			? [
 					{
-						value: indexChoiceValue(index.index_id, index.embedding_model),
+						value: indexChoiceValue(
+							index.index_id,
+							index.embedding_model,
+							index.vector_store_connection_id,
+						),
 						indexId: index.index_id,
 						embeddingModel: index.embedding_model,
+						vectorStoreConnectionId: index.vector_store_connection_id,
+						vectorStoreName: index.vector_store_name,
 						chunks: index.chunks,
```

## Self-check (CLAUDE.md UI checks)

| Check | Answer |
|---|---|
| Earned containers | The notice is an `Alert tone="notice"` (status signal). The Select is a control. No new frame. |
| Button ladder | "Add connection" is a `text` link with `ArrowRight`. "Copy prompt" is a `text` button with `Copy`. No new `primary` or `secondary`. |
| Navigation levels | Index builder stays level 2. Add connection opens a level 2 screen in Storage. No drawer. |
| Predictability | "Vector store" is the label in the builder, the Indexes table and Setup. The store shows by its connection name, with the same logo everywhere. |
