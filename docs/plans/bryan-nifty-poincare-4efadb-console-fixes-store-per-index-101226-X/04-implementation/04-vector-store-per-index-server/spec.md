# Vector store per index (server)

| | |
|---|---|
| **What changes** | Each index belongs to one vector store connection. Builds, listing, deletes and experiment runs use that store. |
| **Who notices** | API and MCP callers. The UI uses it in module 05. |
| **Files** | 2 new · 22 edited · 0 deleted |
| **Depends on** | [Index listing of every embedding model](../02-index-listing-every-model/spec.md) |

## Today → Proposed

**Today.** The app has one active vector store. Every index lives in it, and listing reads only it. A switch of the active store re-indexes every knowledge base. The BM25 collection has the same name as the vector collection.

**Proposed.** An index is (knowledge base, embedding model, index id, vector store connection). Listing reads every vector store connection. The active store is only the default for new indexes, bootstrap and `/rag/execute`. Each BM25 collection name ends with a digest of its vector store connection.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/vector_stores/naming.py` | `EDIT` | `+16 −2` | `lexical_collection_name_for`; `CollectionNamer` takes the store connection. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | `~+6 −4` | Writes and checks the lexical collection with `lexical_collection_for`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/bm25.py` | `EDIT` | `~+2 −2` | Searches `lexical_collection_for`. |
| `packages/rag-sdk/tests/test_collection_naming.py` | `EDIT` | `~+30` | Two stores give two lexical names; the length stays at most 63. |
| `apps/server/src/rag_server/application/indexes/schemas.py` | `EDIT` | `+6 −0` | Store fields on `IndexInfo`, `IndexBuildRequest`, `IndexBuild`. |
| `apps/server/src/rag_server/application/indexes/stores.py` | `NEW` | `~+70` | `VectorStoreTarget` and `vector_store_targets()`: one entry per vector store connection. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `~+60 −30` | Listing over targets; build, delete and default take a target. |
| `apps/server/src/rag_server/application/indexes/registry.py` | `EDIT` | `~+4` | A build records its store; the key does not change. |
| `apps/server/src/rag_server/application/infrastructure/resolution.py` | `EDIT` | `~+12` | `strategy_key_with_vector_store(connection_id)`. |
| `apps/server/src/rag_server/application/infrastructure/switching.py` | `EDIT` | `+0 −1` | `VECTOR_STORE` leaves `REINDEXING_KINDS`. |
| `apps/server/src/rag_server/application/knowledge_bases/lexical_migration.py` | `NEW` | `~+50` | Boot step: copies each unsuffixed lexical collection to its suffixed name. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/service.py` | `EDIT` | `~+10 −4` | Deletes the collections of a knowledge base in every vector store. |
| `apps/server/src/rag_server/application/jobs/{schemas,contenders,service}.py` | `EDIT` | `~+40 −10` | Contender store; group executions by (selections, store); per-contender provenance. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+30 −8` | `get_strategy_components` and `get_ingestion_pipeline` take a non-active infrastructure key; boot runs the lexical migration. |
| `apps/server/src/rag_server/api/knowledge_bases/{router,dependencies,schemas}.py` | `EDIT` | `~+35 −15` | Endpoints resolve the target from the request; `IndexReference` gets the store. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `~+8 −4` | Readiness check per (model, index, store). |
| `apps/agent-interface/src/ragson_agent/mcp/tools/indexes.py` | `EDIT` | `~+15 −3` | `build_index` takes an optional store; `list_indexes` shows it. |
| `apps/server/tests/test_index_stores.py` | `EDIT` | `~+90` | Two fake vector stores: build, list, delete, contender run. |

## Steps

### Unit 1 — `feat(sdk): give each vector store its own lexical collection`

- [ ] **1. Add the lexical name.** Add `lexical_collection_name_for(vector_collection, vector_store_connection_id)` and `CollectionNamer.lexical_collection_for`.
    - *Done when* the naming test passes for two stores and a 63-character vector name.
- [ ] **2. Use it in ingestion and BM25.** The pipeline and `BM25Retriever` read and write only the lexical name.
    - *Done when* `make test-sdk` passes.
- [ ] **3. Migrate the lexical collections on boot.** Before bootstrap, copy each unsuffixed lexical collection to the suffix of the active vector store, then delete the old one.
    - *Done when* a second boot finds nothing to migrate and logs no event.

> [!WARNING]
> Run the migration before `bootstrap_knowledge_bases`. If bootstrap runs first, `_lexical_in_sync` sees no lexical manifest and re-embeds every default index.

### Unit 2 — `feat(indexes): store each index in a chosen vector store connection`

- [ ] **4. Add the store to the index schemas.** Add the fields of the Contracts section.
    - *Done when* `IndexInfo` serializes `vector_store_connection_id`.
- [ ] **5. List every target.** `vector_store_targets()` returns one target per vector store connection whose state is not failing. Listing runs over all targets.
    - *Done when* two fake stores with one index each return two rows.
- [ ] **6. Build into the chosen store.** `IndexBuildRequest.vector_store_connection_id` selects the target; `None` uses the active store. The ingestion pipeline gets an infrastructure key with that vector store.
    - *Done when* a build into the second store creates its collection only there.
- [ ] **7. Delete and promote per store.** Delete removes the collection and its suffixed lexical collection in the target only. Make default refuses an index outside the active store (HTTP 409).
    - *Done when* a delete in one store leaves the same index in the other store ready.

> [!WARNING]
> Refuse a build while the same (knowledge base, model, index id) builds in another store. The registry, `pending_index_builds` and the batch checkpoints use keys without the store.

### Unit 3 — `feat(experiments): run each contender against the store of its index`

- [ ] **8. Add the store to contenders.** `ContenderRequest.vector_store_connection_id`; `None` resolves to the active store at submit time. `Contender` keeps the id and its `StoreProvenance`.
    - *Done when* a stored experiment shows the store of each contender.
- [ ] **9. Group executions by store.** `plan_experiment_execution` keys executions by (selections, store). `get_strategy_components` takes the infrastructure key.
    - *Done when* two contenders that differ only by store query two fake stores.
- [ ] **10. Check readiness per store.** `submit_experiment` checks each (model, index, store) in its own target.
    - *Done when* a missing index in the second store gives HTTP 409 with the store name.

### Unit 4 — `feat(infrastructure): stop re-indexing when the default vector store changes`

- [ ] **11. Remove the vector store from the re-index kinds.** A switch changes only the default store.
    - *Done when* a switch schedules no `reindex_knowledge_bases`.
- [ ] **12. Delete a knowledge base in every store.** `_delete_stored_data` runs over every target.
    - *Done when* a delete leaves no collection of that knowledge base in either fake store.

> [!WARNING]
> Tell the user in the switch dialog that existing indexes stay in the old store. Module 05 changes the copy of the database switch drawer for the vector store kind.

### Unit 5 — `feat(mcp): build and list indexes per vector store`

- [ ] **13. Add the store to the MCP index tools.** `build_index` takes `vector_store_connection_id`; `list_indexes` prints the store name.
    - *Done when* the agent-interface tests pass.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/vector_stores/naming.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/vector_stores/naming.py
+++ b/packages/rag-sdk/src/rag_sdk/vector_stores/naming.py
@@ -9,3 +9,5 @@
 EMBEDDING_MODEL_DIGEST_LENGTH = 10
 INDEX_DIGEST_LENGTH = 8
 INDEX_COLLECTION_BASE_LENGTH = COLLECTION_NAME_MAX_LENGTH - INDEX_DIGEST_LENGTH - 1
+STORE_DIGEST_LENGTH = 6
+LEXICAL_COLLECTION_BASE_LENGTH = COLLECTION_NAME_MAX_LENGTH - STORE_DIGEST_LENGTH - 1
 
@@ -40,9 +42,23 @@ def collection_name_for(
     return f"{index_collections_prefix_for(default_collection)}_{index_digest}"
 
 
+def lexical_collection_name_for(vector_collection: str, vector_store_connection_id: str) -> str:
+    store_digest = short_digest(vector_store_connection_id, STORE_DIGEST_LENGTH)
+    return f"{vector_collection[:LEXICAL_COLLECTION_BASE_LENGTH]}_{store_digest}"
+
+
 class CollectionNamer:
-    def __init__(self, *, embedding_model_name: str) -> None:
+    def __init__(self, *, embedding_model_name: str, vector_store_connection_id: str) -> None:
         self._embedding_model_name = embedding_model_name
+        self._vector_store_connection_id = vector_store_connection_id
 
     def collection_for(self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID) -> str:
         return collection_name_for(knowledge_base_id, self._embedding_model_name, index_id)
+
+    def lexical_collection_for(
+        self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID
+    ) -> str:
+        return lexical_collection_name_for(
+            self.collection_for(knowledge_base_id, index_id), self._vector_store_connection_id
+        )
```

> [!DECISION]
> Keep the vector collection names as they are. Only the lexical names change, so no vector collection moves and no embedding runs again.

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -178,15 +178,20 @@ def list_indexes(
 def list_indexes(
     knowledge_base_id: str,
-    vector_store: VectorStore,
+    target: VectorStoreTarget,
     embedding_model: str,
     registry: IndexBuildRegistry,
 ) -> list[IndexInfo]:
-    stored_by_index_id = _stored_indexes_by_id(knowledge_base_id, vector_store, embedding_model)
+    stored_by_index_id = {
+        index_id: index.model_copy(update=target.index_fields())
+        for index_id, index in _stored_indexes_by_id(
+            knowledge_base_id, target.store, embedding_model
+        ).items()
+    }
     indexes_by_id = dict(stored_by_index_id)
-    for build in registry.builds_for(knowledge_base_id, embedding_model):
+    for build in registry.builds_for(knowledge_base_id, embedding_model):
-        build_is_settled = build.status is IndexStatus.READY
-        if build_is_settled:
+        if build.status is IndexStatus.READY or build.vector_store_connection_id != target.connection_id:
             continue
@@ -212,11 +217,14 @@ def list_indexes_of_every_embedding_model(
 def list_indexes_of_every_embedding_model(
     knowledge_base_id: str,
-    vector_store: VectorStore,
+    targets: Sequence[VectorStoreTarget],
     registry: IndexBuildRegistry,
     *,
     current_embedding_model: str,
 ) -> list[IndexInfo]:
-    embedding_models = _stored_embedding_models(
-        knowledge_base_id, vector_store
-    ) | registry.embedding_models_for(knowledge_base_id)
     return [
         index.model_copy(...)
-        for embedding_model in sorted(embedding_models)
-        for index in list_indexes(knowledge_base_id, vector_store, embedding_model, registry)
+        for target in targets
+        for embedding_model in sorted(
+            _stored_embedding_models(knowledge_base_id, target.store)
+            | registry.embedding_models_for(knowledge_base_id, target.connection_id)
+        )
+        for index in list_indexes(knowledge_base_id, target, embedding_model, registry)
     ]
```

### `apps/server/src/rag_server/application/indexes/stores.py` (new)

```python
@dataclass(frozen=True)
class VectorStoreTarget:
    connection_id: str
    display_name: str
    infrastructure_type: InfrastructureType
    is_active: bool
    store: VectorStore

    def index_fields(self) -> dict[str, object]: ...  # the IndexInfo store fields


def vector_store_targets(
    connections: InfrastructureConnectionService, factory: InfrastructureFactory
) -> list[VectorStoreTarget]:
    """Every vector store connection that is not failing, the active one first."""


def vector_store_target(
    connection_id: str | None,
    connections: InfrastructureConnectionService,
    factory: InfrastructureFactory,
) -> VectorStoreTarget:
    """The named connection, or the active one for None. Raises UnknownConnectionError."""
```

> [!DECISION]
> Skip a failing connection in the listing and log `vector_store_skipped_in_index_listing`. One broken store must not break every index screen. Module 05 names the skipped store from the connections query.

### `apps/server/src/rag_server/application/jobs/contenders.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/contenders.py
+++ b/apps/server/src/rag_server/application/jobs/contenders.py
@@ -55,10 +55,13 @@ def plan_experiment_execution(
-    executions_by_selections = {request.providers.model_dump_json(): shared_execution}
+    active_store = shared_execution.active_vector_store_connection_id
+    executions_by_key = {(request.providers.model_dump_json(), active_store): shared_execution}
     contender_executions: list[ContenderExecution] = []
     for contender_request in request.contenders:
         selections = merged_selections(request.providers, contender_request.providers)
-        selections_key = selections.model_dump_json()
-        if selections_key not in executions_by_selections:
-            executions_by_selections[selections_key] = execution_for(selections)
-        execution = executions_by_selections[selections_key]
+        store = contender_request.vector_store_connection_id or active_store
+        execution_key = (selections.model_dump_json(), store)
+        if execution_key not in executions_by_key:
+            executions_by_key[execution_key] = execution_for(selections, store)
+        execution = executions_by_key[execution_key]
```

## Contracts

```python
class IndexInfo(FrozenModel):
    ...
    vector_store_connection_id: str
    vector_store_name: str            # display name of the connection
    vector_store_type: InfrastructureType
    in_default_vector_store: bool     # the active store of the vector_store kind

class IndexBuildRequest(BaseModel):
    chunking: ChunkingConfig
    replace_default: bool = False
    embedding: ProviderSelection | None = None
    vector_store_connection_id: str | None = None   # None = the active vector store

class IndexReference(BaseModel):
    index_id: str
    embedding_model: str
    vector_store_connection_id: str

class ContenderRequest(BaseModel):
    ...
    vector_store_connection_id: str | None = None

class Contender(FrozenModel):
    ...
    vector_store_connection_id: str | None = None   # None in experiments saved before
    vector_store: StoreProvenance | None = None
```

`replace_default=True` is valid only with the active vector store. The server answers HTTP 409 otherwise.
