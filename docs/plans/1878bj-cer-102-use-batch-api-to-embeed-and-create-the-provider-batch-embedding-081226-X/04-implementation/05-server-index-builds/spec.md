# Server index builds: batch wiring, persistence and resume

| | |
|---|---|
| **What changes** | Index builds use provider batches automatically, persist each pending batch, and resume after a restart. |
| **Who notices** | Users who build an index with OpenAI, Azure OpenAI or OpenRouter. The build is cheaper and survives a restart. |
| **Files** | 5 new · 7 edited · 0 deleted |
| **Depends on** | [SDK ingestion](../03-sdk-ingestion/spec.md), [Server providers](../04-server-providers/spec.md) |

## Today → Proposed

**Today.** `IndexBuildRegistry` keeps builds only in memory. After a restart, a half-built index shows `BUILDING` forever.

**Proposed.** A batch-enabled build writes a pending build row and SDK checkpoints to the app database. On boot, the server restarts each pending build, and the pipeline polls the stored batch.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/app_database/base.py` | `EDIT` | `~+45` | `IndexBuildResumeStore` ABC: pending builds and batch checkpoints. |
| `apps/server/src/rag_server/infrastructure/app_database/schemas.py` | `EDIT` | `~+15` | `PendingIndexBuild` DTO. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py` | `EDIT` | `~+25` | Tables `pending_index_builds` and `embedding_batch_checkpoints`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/index_builds.py` | `NEW` | `~+90` | SQL implementation of the store. |
| `apps/server/src/rag_server/infrastructure/app_database/mongo/index_builds.py` | `NEW` | `~+80` | Mongo implementation of the store. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_database.py` | `EDIT` | `~+5` | Expose the store. |
| `apps/server/src/rag_server/infrastructure/app_database/mongo/app_database.py` | `EDIT` | `~+5` | Expose the store. |
| `apps/server/src/rag_server/application/indexes/checkpoints.py` | `NEW` | `~+30` | `AppDatabaseEmbeddingBatchCheckpoints`: the SDK port on the store. |
| `apps/server/src/rag_server/application/indexes/resume.py` | `NEW` | `~+60` | `resume_index_builds`: restart each pending build on boot. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `~+30 −4` | Set `use_provider_batch`, write and clear the pending row, pass the stop event. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | `~+4` | `supports_provider_batch` property (read by the service). |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+25 −1` | Pipeline wiring, stop event, resume task in `lifespan`. |

## Steps

### Unit 6 — `feat(indexes): persist pending index builds and batch checkpoints`

- [ ] **1. Add the DTO and the store port.** Define the shapes in the Contracts section.
    - *Done when* both app database backends must implement the store.
- [ ] **2. Add the SQL tables and store.** Key checkpoints by collection, pending builds by knowledge base, embedding model and index id. Store the handles and the chunking as JSON.
    - *Done when* the tables exist after boot on SQLite and Postgres.
- [ ] **3. Add the Mongo store.** Use one collection per table, with the same keys.
    - *Done when* save, load and clear behave the same on both backends.

### Unit 7 — `feat(indexes): use provider batches in index builds and resume them on boot`

- [ ] **4. Wire the pipeline.** `get_ingestion_pipeline` passes `embedding_batch_client(embedding_key)`, the checkpoints adapter and the batch settings in `IngestionConfig`.
    - *Done when* a local embedding model gets `embedding_batch_client=None`.
- [ ] **5. Mark the build.** `start_index_build` sets `use_provider_batch` from `pipeline.supports_provider_batch`. If it is true, save a `PendingIndexBuild` before the task starts.
    - *Done when* the row holds the knowledge base, index id, chunking and embedding selection.
- [ ] **6. Settle the row.** `_run_build` deletes the pending row when the build ends `READY` or `FAILED`. It keeps the row on `IngestionInterruptedError`.
    - *Done when* a shutdown during the wait leaves the row and the checkpoint.
- [ ] **7. Stop on shutdown.** Create one `threading.Event` in `lifespan`. Pass it to every index build. Set it on shutdown.
    - *Done when* the server stops within one poll interval during a batch wait.
- [ ] **8. Resume on boot.** After the stores are ready, `resume_index_builds` resolves the stored embedding selection, builds the pipeline and calls `start_index_build` again.
    - *Done when* a restart shows the build as `BUILDING` with the `embedding_batch` step, and no new batch is submitted.
- [ ] **9. Handle a resume that cannot start.** If the connection is gone or the knowledge base is deleted, delete the row and its checkpoint. Log `index_build_resume_skipped` with the reason.
    - *Done when* a deleted connection does not block the boot.

> [!WARNING]
> Run the resume after the bootstrap ingestion. Both take the per-knowledge-base lock, and the bootstrap must not delete a collection that a resumed build fills.

> [!WARNING]
> Never resume when `embedding_batches_enabled` is false. Delete the pending rows instead, so the next build starts clean.

## Changes

> [!NOTE]
> Pseudocode level. Hunks show the changed signatures and call sites only.

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -219,9 +219,12 @@ async def _run_build
 async def _run_build(
-    build: IndexBuild, pipeline: IngestionPipeline, tables: KnowledgeBaseTables
+    build: IndexBuild,
+    pipeline: IngestionPipeline,
+    tables: KnowledgeBaseTables,
+    resume: IndexBuildResume,
 ) -> None:
     try:
         await run_ingestion(
             ...
             rebuild=True,
+            use_provider_batch=resume.use_provider_batch,
+            stop_requested=resume.stop_requested,
             tables=tables,
@@ -250,6 +253,7 @@ def start_index_build
 def start_index_build(
     knowledge_base_id: str,
     request: IndexBuildRequest,
     pipeline: IngestionPipeline,
     registry: IndexBuildRegistry,
     tables: KnowledgeBaseTables,
+    resume: IndexBuildResumeContext,
 ) -> IndexBuild:
```

`run_ingestion` in `application/knowledge_bases/service.py` forwards `use_provider_batch` into `IngestionRequest` and `stop_requested` into `pipeline.ingest`.

> [!DECISION]
> Only batch-enabled builds write a pending row. A synchronous build that a restart interrupts keeps today's behaviour.

## Contracts

```text
PendingIndexBuild:
    knowledge_base_id: str, index_id: str, chunking: ChunkingConfig,
    embedding_connection_id: str, embedding_model: str, started_at: datetime

class IndexBuildResumeStore(AppDatabaseRepository, ABC):
    def save_pending(self, build: PendingIndexBuild) -> None
    def delete_pending(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> None
    def list_pending(self) -> tuple[PendingIndexBuild, ...]
    def load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None
    def save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None
    def clear_checkpoint(self, collection: str) -> None
```
