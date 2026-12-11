# Cold start (CER-109)

| | |
|---|---|
| **What changes** | The first experiment after a boot starts in about one second instead of 5 to 12 seconds. Later starts check their indexes at the same time. |
| **Who notices** | The user who clicks Start experiment. |
| **Files** | 1 new · 2 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `POST /experiments` builds the answer evaluator inside the request. On the first submit, that imports `lettucedetect` (4 to 9.5 s), and a local reranker or embedding model imports `sentence_transformers` (about 4 s). The router then checks each required index one after the other.

**Proposed.** A daemon thread does these imports after startup, so the request finds them ready. The router checks every required index in parallel.

```callstack [POST /experiments, first submit after boot]
 submit_experiment()
 ├── get_experiment_execution()
 │   └── get_answer_evaluator()
-│       └── get_hallucination_detector()     # imports lettucedetect: 4-9.5 s
+│       └── get_hallucination_detector()     # cached by the warm-up thread
 │   └── _strategy_components_for_key()
-│       └── LocalProviderAdapter.build_reranker()  # imports sentence_transformers: ~4 s
+│       └── LocalProviderAdapter.build_reranker()  # module already imported
-├── for each index: await to_thread(ensure_knowledge_bases_ready_or_http)   # sequential
+├── await gather(to_thread(ensure_knowledge_bases_ready_or_http) per index)  # parallel
 └── submit_experiment_job()
```

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/execution/warm_up.py` | `NEW` | `~+35` | `warm_up_heavy_imports(build_hallucination_detector)`: runs in a daemon thread. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+6 −0` | `lifespan` starts the warm-up thread. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `+24 −20` | Checks the required indexes with `asyncio.gather`. |

## Steps

### Unit 1 — `perf(server): import the heavy model libraries at boot (CER-109)`

- [ ] **1. Write the warm-up.** Build the hallucination detector through `get_hallucination_detector()`. Import the two `sentence_transformers` integration modules when the package is installed. Log `heavy_imports_warmed` with the seconds.
    - *Done when* a test with a fake detector factory sees one call, and a missing package logs `heavy_import_skipped`.
- [ ] **2. Start it in `lifespan`.** Start a `threading.Thread(daemon=True, name="heavy-import-warm-up")` after `_prepare_admin_setup`.
    - *Done when* the server log shows `heavy_imports_warmed`, and the first submit after boot takes less than 2 s on a local SQLite and Chroma setup.

> [!WARNING]
> Catch only `ImportError` in the warm-up. The project rules forbid `except Exception` outside the documented vendor boundaries.

> [!WARNING]
> Do not load model weights in the warm-up. `LazyLoadedModel` loads them on the first use, and an eager load would take hundreds of MB of memory on servers that never run an experiment.

### Unit 2 — `perf(server): check the indexes of an experiment in parallel (CER-109)`

- [ ] **3. Gather the readiness checks.** Build one `asyncio.to_thread` call per required index and await them with `asyncio.gather(..., return_exceptions=True)`. Raise the first failure in the sorted order of the indexes.
    - *Done when* an experiment with three indexes in Chroma calls `describe_collection` three times at the same time, and a missing index still returns the same HTTP 409 message.

> [!DECISION]
> Raise the first failure in the sorted index order, not the first to finish. The error message then stays the same between two submits.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/execution/warm_up.py` (new)

```python
import importlib
import importlib.util
import time
from collections.abc import Callable

from rag_server.logging_config import get_logger

logger = get_logger(__name__)

SENTENCE_TRANSFORMERS_MODULES = (
    "rag_sdk.integrations.sentence_transformers.embedding_model",
    "rag_sdk.integrations.sentence_transformers.cross_encoder_reranker",
)


def warm_up_heavy_imports(build_hallucination_detector: Callable[[], object]) -> None:
    """Pays the import of torch and transformers before the first experiment does."""
    started_at = time.perf_counter()
    try:
        build_hallucination_detector()
    except ImportError as error:
        logger.warning("heavy_import_skipped", library="lettucedetect", error=str(error))
    if importlib.util.find_spec("sentence_transformers") is not None:
        for module_name in SENTENCE_TRANSFORMERS_MODULES:
            importlib.import_module(module_name)
    logger.info("heavy_imports_warmed", seconds=round(time.perf_counter() - started_at, 2))
```

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -963,2 +963,8 @@ async def lifespan(app: FastAPI) -> AsyncIterator[None]:
     _prepare_admin_setup(app, settings)
+    threading.Thread(
+        target=warm_up_heavy_imports,
+        args=(get_hallucination_detector,),
+        name="heavy-import-warm-up",
+        daemon=True,
+    ).start()
     stop_requested = threading.Event()
```

### `apps/server/src/rag_server/api/experiments/router.py`

```diff
--- a/apps/server/src/rag_server/api/experiments/router.py
+++ b/apps/server/src/rag_server/api/experiments/router.py
@@ -105,20 +105,24 @@ async def submit_experiment(...)
-    for (embedding_model_name, index_id, _), contender_execution in sorted(
-        required_indexes.items(), key=itemgetter(0)
-    ):
-        vector_store = contender_execution.contender.vector_store
-        await asyncio.to_thread(
-            partial(
-                ensure_knowledge_bases_ready_or_http,
-                vector_store_name=(...),
-            ),
-            [request.knowledge_base_id],
-            settings,
-            contender_execution.components.vector_store,
-            embedding_model_name,
-            [index_id],
-        )
+    readiness_checks = [
+        asyncio.to_thread(
+            partial(
+                ensure_knowledge_bases_ready_or_http,
+                vector_store_name=vector_store_name_of(contender_execution),
+            ),
+            [request.knowledge_base_id],
+            settings,
+            contender_execution.components.vector_store,
+            embedding_model_name,
+            [index_id],
+        )
+        for (embedding_model_name, index_id, _), contender_execution in sorted(
+            required_indexes.items(), key=itemgetter(0)
+        )
+    ]
+    for outcome in await asyncio.gather(*readiness_checks, return_exceptions=True):
+        if isinstance(outcome, BaseException):
+            raise outcome
```
