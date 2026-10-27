# Background bootstrap

| | |
|---|---|
| **What changes** | The lifespan starts the knowledge base bootstrap as a task and yields at once. The API answers before the sync ends. |
| **Who notices** | Every user of the API and the UI after a start or a reload. |
| **Size** | 0 new · 5 edited · M |
| **Depends on** | Nothing |

## Files

| File | Change | What happens |
|---|---|---|
| `apps/server/src/rag_server/application/knowledge_bases/schemas.py` | `EDIT` | Add `KnowledgeBaseSyncState`. |
| `apps/server/src/rag_server/application/knowledge_bases/errors.py` | `EDIT` | Add `KnowledgeBaseBootstrapStoppedError`. |
| `apps/server/src/rag_server/application/knowledge_bases/registry.py` | `EDIT` | Add `KnowledgeBaseBootstrapTracker`. |
| `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py` | `EDIT` | Add a `progress` parameter to `bootstrap_knowledge_bases` and pass it to `run_ingestion`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | Run `_bootstrap` in a task. Stop it before `close_all()`. Add `get_knowledge_base_bootstrap_tracker`. |

## Steps

- [ ] **1. Add the sync state type and the stop error.** The error must not subclass `RagSdkError`.
    - *Done when* `bootstrap.py` does not catch the stop error in its `except RagSdkError` blocks.
- [ ] **2. Add the bootstrap tracker.** Keep one state behind a `threading.Lock`, like `DatabaseCopyTracker`.
    - *Done when* `state` moves `syncing` to `ready` or `failed`, or is `skipped`.
- [ ] **3. Pass a progress listener through the bootstrap.** Default it to `ignore_progress`, so `reindex_knowledge_bases` does not change.
    - *Done when* `switching.py` compiles without edits.
- [ ] **4. Run the bootstrap as a background task.** Start the task where the lifespan awaits `_bootstrap` today.
    - *Done when* the log shows `Application startup complete` before `bootstrap_completed`.
- [ ] **5. Stop the bootstrap before the clients close.** Set the stop event, wait with a timeout, then cancel.
    - *Done when* a reload during the bootstrap logs `bootstrap_stopped` and no store error after `close_all`.

> [!WARNING]
> Keep `make check` green. `test_api_e2e.py` has two tests that expect the bootstrap to end before the first request. They must wait for the tracker state to leave `syncing`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/knowledge_bases/schemas.py`

```diff
// apps/server/src/rag_server/application/knowledge_bases/schemas.py
+KnowledgeBaseSyncState = Literal["syncing", "ready", "failed", "skipped"]
```

### `apps/server/src/rag_server/application/knowledge_bases/registry.py`

```python
class KnowledgeBaseBootstrapTracker:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state: KnowledgeBaseSyncState = "skipped"

    @property
    def state(self) -> KnowledgeBaseSyncState: ...
    def start(self) -> None: ...                       # -> "syncing"
    def finish(self, summary: BootstrapSummary) -> None: ...  # "failed" if summary.failed else "ready"
    def fail(self) -> None: ...                        # -> "failed"
    def skip(self) -> None: ...                        # -> "skipped"
```

### `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py`

```diff
// apps/server/src/rag_server/application/knowledge_bases/bootstrap.py
 async def bootstrap_knowledge_bases(
     settings: Settings,
     pipeline: IngestionPipeline,
     vector_store: VectorStore,
     graph_store: GraphStore | None,
+    *,
+    progress: ProgressListener = ignore_progress,
 ) -> BootstrapSummary:
 ...
-async def _sync_knowledge_base(pipeline: IngestionPipeline, knowledge_base_id: str) -> BootstrapOutcome:
+async def _sync_knowledge_base(
+    pipeline: IngestionPipeline, knowledge_base_id: str, progress: ProgressListener
+) -> BootstrapOutcome:
     try:
-        report = await run_ingestion(pipeline, knowledge_base_id, chunking=None, rebuild=False)
+        report = await run_ingestion(
+            pipeline, knowledge_base_id, chunking=None, rebuild=False, progress=progress
+        )
```

Pass `progress` to `_rebuild_knowledge_base` the same way.

### `apps/server/src/rag_server/composition.py`

```diff
// apps/server/src/rag_server/composition.py
-async def _bootstrap(app: FastAPI, settings: Settings) -> None:
+async def _bootstrap(app: FastAPI, settings: Settings, stop_requested: threading.Event) -> None:
+    tracker = app.state.knowledge_base_bootstrap
     resolver = overridden_provider(app, get_provider_selection_resolver)()
     try:
         default_embedding_key = resolver.resolve_embedding(None)
     except BOOTSTRAP_SKIPPING_ERRORS as error:
         logger.warning("bootstrap_skipped_no_embedding_provider", reason=str(error))
+        tracker.skip()
         return
+    tracker.start()
     infrastructure_key = overridden_provider(app, get_active_infrastructure_key)()
     async with app.state.reindex_lock:
-        await bootstrap_knowledge_bases(
+        summary = await bootstrap_knowledge_bases(
             ...,
+            progress=partial(_stop_when_requested, stop_requested),
         )
+    tracker.finish(summary)
     app.state.tracing.flush()
```

```python
def _stop_when_requested(stop_requested: threading.Event, update: ProgressUpdate) -> None:
    if stop_requested.is_set():
        raise KnowledgeBaseBootstrapStoppedError


async def _run_bootstrap(app: FastAPI, settings: Settings, stop_requested: threading.Event) -> None:
    try:
        await _bootstrap(app, settings, stop_requested)
    except KnowledgeBaseBootstrapStoppedError:
        logger.info("bootstrap_stopped")
    except Exception:
        # A broken bootstrap must never stop the API from serving.
        logger.exception("bootstrap_failed")
        app.state.knowledge_base_bootstrap.fail()
```

Lifespan changes:

```diff
// apps/server/src/rag_server/composition.py (lifespan)
+    app.state.knowledge_base_bootstrap = KnowledgeBaseBootstrapTracker()
 ...
-    if settings.bootstrap_on_startup:
-        try:
-            await _bootstrap(app, settings)
-        except Exception:
-            logger.exception("bootstrap_failed")
+    stop_bootstrap = threading.Event()
+    bootstrap_task = (
+        asyncio.create_task(_run_bootstrap(app, settings, stop_bootstrap))
+        if settings.bootstrap_on_startup
+        else None
+    )
     ...
     yield
+    if bootstrap_task is not None:
+        stop_bootstrap.set()
+        with suppress(TimeoutError):
+            await asyncio.wait_for(asyncio.shield(bootstrap_task), BOOTSTRAP_STOP_TIMEOUT_SECONDS)
+        bootstrap_task.cancel()
+        with suppress(asyncio.CancelledError):
+            await bootstrap_task
     ...
     overridden_provider(app, get_infrastructure_factory)().close_all()
```

> [!DECISION]
> Wait for the task before cancelling it. A cancel releases the locks while the `to_thread` worker keeps writing. The stop error ends the worker at its next progress update.

> [!WARNING]
> Keep the tracker state `skipped` when `bootstrap_on_startup` is false. Module 5 shows `skipped` as a normal state.

```python
def get_knowledge_base_bootstrap_tracker(request: Request) -> KnowledgeBaseBootstrapTracker:
    return request.app.state.knowledge_base_bootstrap
```

> [!NOTE]
> `BOOTSTRAP_STOP_TIMEOUT_SECONDS` is a module constant (for example 10). A progress update comes after each concept chunk, embed batch and graph batch.
