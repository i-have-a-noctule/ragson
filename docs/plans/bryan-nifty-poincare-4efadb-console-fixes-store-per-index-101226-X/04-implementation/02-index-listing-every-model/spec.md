# Index listing of every embedding model

| | |
|---|---|
| **What changes** | Every index screen lists the indexes of every embedding model, with the same count. |
| **Who notices** | Users on the Knowledge bases table, the knowledge base details screen and New experiment. |
| **Files** | 0 new · 9 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** New experiment says "2 indexes". The details screen says "Indexes 1", because it shows only the indexes of the Embedding role default model.

**Proposed.** The details screen, the table and New experiment read one list: the indexes of every embedding model. A "current model" tag marks the indexes of the Embedding role default.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/indexes/schemas.py` | `EDIT` | `+1 −0` | `IndexInfo.uses_current_embedding_model: bool = False`. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `+9 −4` | `list_indexes_of_every_embedding_model` takes the current model and sets the marker. |
| `apps/server/src/rag_server/api/knowledge_bases/router.py` | `EDIT` | `~+3 −1` | Passes the resolved current model to the every-model listing. |
| `apps/server/src/rag_server/api/knowledge_bases/schemas.py` | `EDIT` | `~+8 −3` | `IndexBatchDeleteRequest` takes a list of `IndexReference` (index id, embedding model). |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+20 −6` | Regenerated with `pnpm generate:api`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/api/knowledge-base-queries.ts` | `EDIT` | `~+6 −8` | `useIndexCatalog` uses the every-model query. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseDetailsPage.tsx` | `EDIT` | `+4 −3` | Reads the every-model list; the figure strip counts it. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseIndexesTab.tsx` | `EDIT` | `~+18 −6` | Row key from model and index id; "current model" tag; Make default only on current-model rows. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/index-catalog.ts` | `EDIT` | `~+14 −2` | `indexRowKey`, `canMakeDefault`, with tests in `index-catalog.test.ts`. |

## What the user sees

```text
BEFORE  Indexes 1                                   AFTER  Indexes 2
INDEX     EMBEDDING              STATUS             INDEX     EMBEDDING                                STATUS
default   cohere/embed-5-fast    Ready              default   cohere/embed-5-fast  [current model]      Ready
                                                    default   openai/text-embedding-3-small             Ready
```

## Steps

### Unit 1 — `fix(indexes): list the indexes of every embedding model on every screen`

- [ ] **1. Mark the current model on the server.** Add `uses_current_embedding_model` and set it in `list_indexes_of_every_embedding_model`.
    - *Done when* a server test with two models returns one row marked `true`.
- [ ] **2. Accept index references in batch delete.** Replace the single `embedding_model` field with a list of `(index_id, embedding_model)` references.
    - *Done when* one request deletes two `default` indexes of two models.
- [ ] **3. Regenerate the wire types.** Run `pnpm generate:api` and fix the type errors.
    - *Done when* `pnpm check` passes.
- [ ] **4. Switch every screen to the every-model list.** Use `indexesOfEveryEmbeddingModelQueryOptions` in `KnowledgeBaseDetailsPage` and `useIndexCatalog`.
    - *Done when* the details screen, the table and New experiment all say 2 indexes for the same knowledge base.
- [ ] **5. Key, tag and guard the rows.** Key rows with `indexRowKey`. Show the "current model" tag and the `default` tag only on current-model rows. Show Make default only where `canMakeDefault` is true.
    - *Done when* the two `default` rows render with distinct keys and only one has Make default.

> [!WARNING]
> Do not use `index_id` alone as a row key or a selection id. Two models can both hold a `default` index.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -212,11 +212,16 @@ def list_indexes_of_every_embedding_model(
 def list_indexes_of_every_embedding_model(
-    knowledge_base_id: str, vector_store: VectorStore, registry: IndexBuildRegistry
+    knowledge_base_id: str,
+    vector_store: VectorStore,
+    registry: IndexBuildRegistry,
+    *,
+    current_embedding_model: str,
 ) -> list[IndexInfo]:
     embedding_models = _stored_embedding_models(
         knowledge_base_id, vector_store
     ) | registry.embedding_models_for(knowledge_base_id)
     return [
-        index
+        index.model_copy(
+            update={"uses_current_embedding_model": embedding_model == current_embedding_model}
+        )
         for embedding_model in sorted(embedding_models)
         for index in list_indexes(knowledge_base_id, vector_store, embedding_model, registry)
     ]
```

> [!DECISION]
> The server sets the marker. The frontend never reads the Embedding role default, so it cannot know the current model by itself.

### `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseDetailsPage.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseDetailsPage.tsx
+++ b/apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseDetailsPage.tsx
@@ -126,6 +126,6 @@ export function KnowledgeBaseDetailsPage({
 	const navigate = useNavigate();
 	const knowledgeBases = useKnowledgeBases();
-	const embedding = DEFAULT_EMBEDDING;
-	const indexes = useQuery(indexesQueryOptions(knowledgeBaseId, embedding));
+	const indexes = useQuery(
+		indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId),
+	);
 	const deleteIndexes = useDeleteIndexes();
```

### `apps/web-frontend-ui/src/features/knowledge-bases/model/index-catalog.ts`

```ts
export const indexRowKey = (index: IndexInfo) =>
	JSON.stringify([index.embedding_model, index.index_id]);

export const canMakeDefault = (index: IndexInfo) =>
	index.uses_current_embedding_model && !index.is_default && index.status === "ready";
```

> [!NOTE]
> Module 04 adds the vector store connection to `indexRowKey` and `canMakeDefault`. Keep both helpers as the only place that builds an index identity in the frontend.

Remove the hint in `IndexBuildForm.tsx` that says indexes of another model show up only after a role change. It is no longer true.

## Contracts

```python
class IndexInfo(FrozenModel):
    ...
    uses_current_embedding_model: bool = False

class IndexReference(BaseModel):
    index_id: str
    embedding_model: str

class IndexBatchDeleteRequest(BaseModel):
    indexes: list[IndexReference] = Field(min_length=1)
    embedding_connection_id: str | None = None
```
