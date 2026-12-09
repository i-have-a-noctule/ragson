# Root folder filter

| | |
|---|---|
| **What changes** | A search can be restricted to chunks in some root folders of the knowledge base. |
| **Who notices** | Nobody directly. Routing uses it. A first boot re-upserts every default index. |
| **Files** | 0 new · 10 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `ConceptFilter` restricts a search by concept type, tag, status, trust tier and staleness. No store keeps the folder of a chunk as a flat field, so no store can filter on it.

**Proposed.** Each vector and lexical record keeps `root_folder`, the first segment of `concept_path`. `ConceptFilter.root_folders` filters on it in every store, and the `Retriever` base checks it again after the hook.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/chunks/schemas.py` | `EDIT` | `+11 −2` | Add `root_folder_of`, `ConceptFilter.root_folders`; `matches` takes the chunk. |
| `packages/rag-sdk/src/rag_sdk/vector_stores/records.py` | `EDIT` | `+2 −0` | Add the `root_folder` record field. |
| `packages/rag-sdk/src/rag_sdk/vector_stores/schemas.py` | `EDIT` | `~+1 −1` | `CURRENT_RECORD_FORMAT_VERSION = 3`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/base.py` | `EDIT` | `~+1 −1` | `_within_filter` passes the chunk to `matches`. |
| `packages/rag-sdk/src/rag_sdk/integrations/chroma/vector_store.py` | `EDIT` | `~+3 −0` | `_concept_where` adds `root_folder $in`. |
| `packages/rag-sdk/src/rag_sdk/integrations/pgvector/vector_store.py` | `EDIT` | `~+3 −0` | The filter clause adds `root_folder = ANY(...)`. |
| `packages/rag-sdk/src/rag_sdk/integrations/qdrant/vector_store.py` | `EDIT` | `~+3 −0` | A `MatchAny` condition on `root_folder`. |
| `packages/rag-sdk/src/rag_sdk/integrations/pinecone/vector_store.py` | `EDIT` | `~+3 −0` | `root_folder: {"$in": [...]}`. |
| `packages/rag-sdk/src/rag_sdk/integrations/weaviate/vector_store.py` | `EDIT` | `~+3 −0` | `Filter.by_property("root_folder").contains_any(...)`. |
| `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/schema.py` | `EDIT` | `~+5 −1` | A `root_folder TEXT` column, its upsert and its `IN` clause. |

## Steps

### Unit 4 — `feat(chunks): filter a search by root folder`

- [ ] **12. Add the filter field.** Add `root_folders` to `ConceptFilter` and `root_folder_of` to `chunks/schemas.py`. Change `matches` to take the chunk.
    - *Done when* `ConceptFilter(root_folders=("policies",))` matches a chunk at `policies/leave.md` and rejects one at `sales/deal.md`.
- [ ] **13. Store the field.** Write `root_folder` in `chunk_to_record`. Set `CURRENT_RECORD_FORMAT_VERSION = 3`.
    - *Done when* the next ingest of an index with version 2 re-upserts its chunks.
- [ ] **14. Filter in every store.** Add the `root_folder` clause to the five vector stores and to the SQLite FTS5 store.
    - *Done when* a filtered vector search and a filtered BM25 search return only chunks of the chosen folders.

> [!WARNING]
> Add the `root_folder` column to `lexical_records` with `ALTER TABLE ... ADD COLUMN` when it is missing. `CREATE TABLE IF NOT EXISTS` does not change an existing table.

> [!WARNING]
> Expect a full re-embedding on the first boot. Bootstrap re-upserts each default index whose manifest has a record format below 3.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/chunks/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/chunks/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/chunks/schemas.py
@@ -22,30 +22,39 @@ class ConceptAttributes(FrozenModel):
 
+def root_folder_of(concept_path: str) -> str:
+    """The first folder of a bundle path; a file at the bundle root has none."""
+    head, separator, _ = concept_path.partition("/")
+    return head if separator else ""
+
+
 # A chunk passes when its concept meets every set constraint; within a tuple, any value matches.
 class ConceptFilter(FrozenModel):
     concept_types: tuple[str, ...] = ()
     tags: tuple[str, ...] = ()
     statuses: tuple[str, ...] = ()
     trust_tiers: tuple[TrustTier, ...] = ()
+    root_folders: tuple[str, ...] = ()
     exclude_stale: bool = False
 
     @model_validator(mode="after")
     def constrains_something(self) -> Self:
         has_value_constraint = bool(
-            self.concept_types or self.tags or self.statuses or self.trust_tiers
+            self.concept_types or self.tags or self.statuses or self.trust_tiers or self.root_folders
         )
         if not (has_value_constraint or self.exclude_stale):
             raise ValueError("a concept filter needs at least one constraint")
         return self
 
-    def matches(self, concept: ConceptAttributes, *, now: datetime) -> bool:
+    def matches(self, chunk: "Chunk", *, now: datetime) -> bool:
+        concept = chunk.concept
         return (
             _allows(self.concept_types, concept.concept_type)
             and _allows(self.statuses, concept.status)
             and _allows(self.trust_tiers, concept.trust_tier)
+            and _allows(self.root_folders, root_folder_of(chunk.concept_path))
             and (not self.tags or not set(self.tags).isdisjoint(concept.tags))
             and not (self.exclude_stale and _is_stale_at(concept, now=now))
         )
```

> [!DECISION]
> Derive the root folder from `concept_path`. Do not add it to `ConceptAttributes`: the folder is a fact of the bundle layout, not of the concept metadata.

### `packages/rag-sdk/src/rag_sdk/vector_stores/records.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/vector_stores/records.py
+++ b/packages/rag-sdk/src/rag_sdk/vector_stores/records.py
@@ -9,6 +9,7 @@ KNOWLEDGE_BASE_ID_FIELD = "knowledge_base_id"
 CONCEPT_PATH_FIELD = "concept_path"
+ROOT_FOLDER_FIELD = "root_folder"
 ORDINAL_FIELD = "ordinal"
@@ -33,6 +34,7 @@ def chunk_to_record(chunk: Chunk) -> StoredChunkRecord:
         KNOWLEDGE_BASE_ID_FIELD: chunk.knowledge_base_id,
         CONCEPT_PATH_FIELD: chunk.concept_path,
+        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
         ORDINAL_FIELD: chunk.ordinal,
```

## Contracts

```python
# packages/rag-sdk/src/rag_sdk/chunks/schemas.py
def root_folder_of(concept_path: str) -> str: ...      # "" for a file at the bundle root

class ConceptFilter(FrozenModel):
    root_folders: tuple[str, ...] = ()                 # any-of, combined with the other fields
    def matches(self, chunk: Chunk, *, now: datetime) -> bool: ...
```
