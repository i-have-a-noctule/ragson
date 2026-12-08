# Ingestion writes to the lexical store

| | |
|---|---|
| **What changes** | Every ingest, delete, prune and index swap keeps the lexical store in step with the vector store. |
| **Who notices** | The admin: the first boot re-ingests every default index once. |
| **Files** | 0 new · 9 edited · 0 deleted |
| **Depends on** | [Lexical store infrastructure kind](../03-lexical-store-kind/spec.md) |

## Today → Proposed

**Today.** Ingestion writes chunks and vectors to the vector store, and concepts to the optional graph store.

**Proposed.** Ingestion also writes chunks to the lexical store, then its manifest, then the vector manifest last. A missing or old lexical manifest forces a full rebuild of the collection.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | `+31 −1` | Constructor takes `lexical_store` and `text_language_of`; sync check; writes and deletes. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+8 −2` | `get_ingestion_pipeline`, `get_knowledge_base_reindex` and `_bootstrap` pass the lexical store. |
| `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py` | `EDIT` | `~+30 −2` | `_prune_orphaned_lexical_collections` next to the vector prune. |
| `apps/server/src/rag_server/application/knowledge_bases/schemas.py` | `EDIT` | `~+1` | `BootstrapSummary.pruned_lexical_collections`. |
| `apps/server/src/rag_server/application/infrastructure/switching.py` | `EDIT` | `~+4 −2` | `reindex_knowledge_bases` takes `lexical_store_provider`. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/service.py` | `EDIT` | `+6 −1` | `_delete_stored_data` deletes the lexical collections of the knowledge base. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `+16 −2` | `delete_index` and `_swap_default_index` follow the vector collection. |
| `apps/server/src/rag_server/api/knowledge_bases/router.py` | `EDIT` | `~+12` | Inject `get_lexical_store` into delete, batch delete, index delete and make default. |
| `apps/server/src/rag_server/api/knowledge_bases/dependencies.py` | `EDIT` | `~+2` | Pass the lexical store where the routes call the services. |

## Steps

### Unit 1 — `feat(ingestion): write chunks to the lexical store`

- [x] **1. Extend the pipeline constructor.** Add keyword-only `lexical_store: LexicalStore` and `text_language_of: Callable[[str], TextLanguage]`.
    - *Done when* `composition.get_ingestion_pipeline` passes both and `pyright` passes.
- [x] **2. Force a rebuild when the lexical store is out of sync.** Compare the lexical manifest with the vector manifest before the fingerprint check.
    - *Done when* an empty lexical store makes the next ingest report `rebuild` and re-embed every chunk.
- [x] **3. Write in the same steps as the vector store.** Upsert each embedded batch, delete stale chunks, and delete the collection on a rebuild.
    - *Done when* the lexical `chunk_count` equals the vector `chunk_count` after an ingest.
- [x] **4. Write the lexical manifest before the vector manifest.** Use the same `report.ingested_at`.
    - *Done when* both manifests show the same `last_ingested_at`.
- [x] **5. Wire the server callers.** Pass the store in composition, reindex and bootstrap.
    - *Done when* the server boots and `/health` is `ok`.

### Unit 2 — `feat(knowledge-bases): delete and move lexical collections with their index`

- [x] **6. Prune orphaned lexical collections on boot.** List collections with `COLLECTION_NAME_PREFIX` that match no knowledge base on disk.
    - *Done when* `BootstrapSummary.pruned_lexical_collections` counts a deleted orphan.
- [x] **7. Delete lexical data with a knowledge base or an index.** Follow the vector loops in `_delete_stored_data` and `delete_index`.
    - *Done when* a deleted knowledge base leaves no row in `lexical_collections`.
- [x] **8. Copy lexical collections on make default.** Mirror the two `copy_collection` calls and the final `delete_collection` of `_swap_default_index`.
    - *Done when* a promoted index answers hybrid queries without a re-ingest.

> [!WARNING]
> Write the vector manifest last. `indexes/service.py` treats a collection without a vector manifest as unbuilt, and the sync check reads both manifests.

> [!WARNING]
> Expect provider cost on the first boot after this unit. Every default index has no lexical manifest, so bootstrap rebuilds it with embeddings.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py
+++ b/packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py
@@ -119,8 +119,10 @@ class IngestionPipeline:
         vector_store: VectorStore,
         graph_store: GraphStore | None,
+        lexical_store: LexicalStore,
+        text_language_of: Callable[[str], TextLanguage],
         config: IngestionConfig,
         tracing: TracingRuntime | None = None,
     ) -> None:
@@ -156,3 +158,6 @@ class IngestionPipeline:
         existing = self._vector_store.describe_collection(collection)
-        requires_rebuild = _requires_rebuild(request, existing)
+        lexical = self._lexical_store.describe_collection(collection)
+        requires_rebuild = _requires_rebuild(request, existing) or not _lexical_in_sync(
+            existing, lexical
+        )
@@ -212,3 +217,6 @@ class IngestionPipeline:
         self._vector_store.delete_chunks(
             ChunkDeletionRequest(collection=collection, chunk_ids=chunk_diff.stale_chunk_ids)
         )
+        self._lexical_store.delete_chunks(
+            LexicalDeletionRequest(collection=collection, chunk_ids=chunk_diff.stale_chunk_ids)
+        )
@@ -360,5 +368,6 @@ class IngestionPipeline:
     def _delete_existing(self, collection: str, knowledge_base_id: str, index_id: str) -> None:
         owns_knowledge_graph = index_id == DEFAULT_INDEX_ID
         if owns_knowledge_graph and self._graph_store is not None:
             self._graph_store.delete_knowledge_base(knowledge_base_id)
         self._vector_store.delete_collection(collection)
+        self._lexical_store.delete_collection(collection)
@@ -402,3 +411,8 @@ class IngestionPipeline:
             self._vector_store.upsert(
                 VectorUpsertRequest(collection=collection, chunks=batch, vectors=embedding.vectors)
             )
+            self._lexical_store.upsert(
+                LexicalUpsertRequest(
+                    collection=collection, language=self._language_of(collection), chunks=batch
+                )
+            )
@@ -504,2 +518,10 @@ class IngestionPipeline:
             return
+        self._lexical_store.upsert(
+            LexicalUpsertRequest(
+                collection=collection,
+                language=self._text_language_of(report.knowledge_base_id),
+                manifest=LexicalCollectionManifest(
+                    last_ingested_at=report.ingested_at,
+                    language=self._text_language_of(report.knowledge_base_id),
+                ),
+            )
+        )
         self._vector_store.upsert(
```

```python
def _lexical_in_sync(existing: VectorCollection | None, lexical: LexicalCollection | None) -> bool:
    if existing is None or existing.manifest is None:
        return True  # a new collection is built in full anyway
    return (
        lexical is not None
        and lexical.manifest is not None
        and lexical.manifest.last_ingested_at == existing.manifest.last_ingested_at
    )
```

> [!DECISION]
> A language change of the knowledge base does not rebuild by itself. The language lives in the upload manifest, and a change there already re-publishes the knowledge base.

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -250,3 +250,4 @@ def delete_index(
     if has_collection:
         vector_store.delete_collection(collection)
+    lexical_store.delete_collection(collection)
     registry.forget(knowledge_base_id, embedding_model, index_id)
@@ -299,6 +300,15 @@ def _swap_default_index(
     vector_store.copy_collection(
         CollectionCopyRequest(
             source=promoted_collection, target=default_collection, index_id=DEFAULT_INDEX_ID
         )
     )
     vector_store.delete_collection(promoted_collection)
+    lexical_store.copy_collection(
+        LexicalCopyRequest(source=promoted_collection, target=default_collection)
+    )
+    lexical_store.delete_collection(promoted_collection)
```

> [!WARNING]
> Copy the demoted default collection in the lexical store too, before the promoted copy overwrites it. Mirror the `demoted_index_id != index_id` branch.

### `apps/server/src/rag_server/application/knowledge_base_drafts/service.py`

```diff
@@ -588,6 +588,9 @@ class KnowledgeBaseDraftService:
         for collection in vector_store.list_collections():
             if collection.startswith(collection_prefix):
                 vector_store.delete_collection(collection)
+        for collection in lexical_store.list_collections():
+            if collection.startswith(collection_prefix):
+                lexical_store.delete_collection(collection)
         if graph_store is not None:
```

## Contracts

```python
class IngestionPipeline:
    def __init__(
        self, *, loader: KnowledgeBaseLoader, embedding_model: EmbeddingModel,
        vector_store: VectorStore, graph_store: GraphStore | None,
        lexical_store: LexicalStore, text_language_of: Callable[[str], TextLanguage],
        config: IngestionConfig, tracing: TracingRuntime | None = None,
    ) -> None: ...

async def reindex_knowledge_bases(
    *, settings: Settings, build_pipeline: ..., vector_store_provider: ...,
    graph_store_provider: ..., lexical_store_provider: Callable[[], LexicalStore],
) -> None: ...
```
