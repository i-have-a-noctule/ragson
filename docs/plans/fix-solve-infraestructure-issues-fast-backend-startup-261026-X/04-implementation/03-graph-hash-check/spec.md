# Graph hash check and Neo4j index

| | |
|---|---|
| **What changes** | An unchanged ingest syncs the graph only when Neo4j holds different concept hashes. Neo4j indexes `:Concept(knowledge_base_id, path)`. |
| **Who notices** | Nobody directly. A graph-only store switch still fills the new graph. |
| **Size** | 0 new · 5 edited · M |
| **Depends on** | [Ingestion fingerprint](../02-ingestion-fingerprint/spec.md) |

## Files

| File | Change | What happens |
|---|---|---|
| `packages/rag-sdk/src/rag_sdk/graph_stores/schemas.py` | `EDIT` | Add `GraphConceptHashesRequest` and `GraphConceptHashes`. |
| `packages/rag-sdk/src/rag_sdk/graph_stores/base.py` | `EDIT` | Add the final `concept_hashes` and the abstract `_concept_hashes`. |
| `packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py` | `EDIT` | Implement `_concept_hashes`. Create the index once, before the first query. |
| `packages/rag-sdk/src/rag_sdk/testing/graph_stores.py` | `EDIT` | Implement `_concept_hashes` from the stored nodes. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | Use the hash check in `_unchanged_report`. |

## Steps

- [ ] **1. Add the `concept_hashes` operation to `GraphStore`.** Follow the shape of `neighborhood`: span, vendor error wrap, one request DTO, one result DTO.
    - *Done when* pyright strict passes on `graph_stores/`.
- [ ] **2. Implement it in Neo4j and in the fake.** Return every `(path, content_hash)` of the knowledge base.
    - *Done when* the fake returns the hashes that `upsert_concepts` stored.
- [ ] **3. Create the Neo4j index once.** Run the index query before the first session of the store instance.
    - *Done when* `SHOW INDEXES` lists `concept_knowledge_base_path` after one query.
- [ ] **4. Sync the graph in the early-return path only when hashes differ.** Compare the full mapping, so a deleted file also counts as a difference.
    - *Done when* an unchanged ingest against an empty graph store fills the graph, and a second one makes no graph writes.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/graph_stores/schemas.py`

```diff
// packages/rag-sdk/src/rag_sdk/graph_stores/schemas.py
+class GraphConceptHashesRequest(FrozenModel):
+    knowledge_base_id: str = Field(min_length=1)
+
+
+class GraphConceptHashes(FrozenModel):
+    content_hashes_by_path: dict[str, str]
```

### `packages/rag-sdk/src/rag_sdk/graph_stores/base.py`

```diff
// packages/rag-sdk/src/rag_sdk/graph_stores/base.py
+    @final
+    def concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
+        span = self._span("concept_hashes", request.knowledge_base_id, 0)
+        with (
+            self._tracing.span(span),
+            self._vendor_errors_wrapped("concept_hashes", GraphStoreOperationError),
+        ):
+            return self._concept_hashes(request)
 ...
+    @abstractmethod
+    def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes: ...
```

### `packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py`

```diff
// packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py
+CONCEPT_HASHES_QUERY = """
+MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
+RETURN c.path AS path, c.content_hash AS content_hash
+"""
+
+CONCEPT_INDEX_QUERY = """
+CREATE INDEX concept_knowledge_base_path IF NOT EXISTS
+FOR (c:Concept) ON (c.knowledge_base_id, c.path)
+"""
 ...
     def _session(self) -> Session:
+        self._ensure_concept_index()
         return self._driver.session(database=self._database)
+
+    def _ensure_concept_index(self) -> None:
+        with self._concept_index_lock:
+            if self._concept_index_ready:
+                return
+            with self._driver.session(database=self._database) as session:
+                session.run(CONCEPT_INDEX_QUERY).consume()
+            self._concept_index_ready = True
```

> [!DECISION]
> Use a composite range index, not a uniqueness constraint. An index works in Neo4j Community and does not fail on existing duplicate nodes.

> [!WARNING]
> Keep `_ping` off this path. `is_reachable` must not create schema or fail because of it.

### `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py`

```python
def _graph_sync_if_changed(self, bundle: KnowledgeBundle, progress: ProgressListener) -> GraphSyncReport:
    if self._graph_store is None:
        progress(ProgressUpdate(step=INGESTION_STEP_LINKING, done=0, total=0))
        return GraphSyncReport()
    stored = self._graph_store.concept_hashes(
        GraphConceptHashesRequest(knowledge_base_id=bundle.knowledge_base_id)
    )
    expected = {concept.path: concept.content_hash for concept in bundle.concepts}
    if stored.content_hashes_by_path != expected:
        return self._sync_graph(bundle, progress)
    progress(ProgressUpdate(step=INGESTION_STEP_LINKING, done=len(expected), total=len(expected)))
    return GraphSyncReport()
```

> [!DECISION]
> The full path of `_ingest` keeps calling `_sync_graph`. Only the early-return path uses the hash check.
