# Deferred vendor imports

| | |
|---|---|
| **What changes** | The server imports `sentence_transformers`, `torch` and `lettucedetect` only when a local model or the hallucination detector is built. |
| **Who notices** | Developers: each reload is about 8s faster. |
| **Size** | 0 new · 2 edited · S |
| **Depends on** | Nothing |

## Files

| File | Change | What happens |
|---|---|---|
| `apps/server/src/rag_server/application/providers/factory.py` | `EDIT` | Move the `CrossEncoderReranker` and `SentenceTransformersEmbeddingModel` imports into `build_reranker` and `_local_embedding_model`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | Move the `LettuceDetectHallucinationDetector` import into `get_hallucination_detector`. |

## Steps

- [ ] **1. Defer the sentence-transformers integrations in `ProviderFactory`.** Import each class inside the branch that builds it.
    - *Done when* `providers/factory.py` has no top-level import from `rag_sdk.integrations.sentence_transformers`.
- [ ] **2. Defer the lettucedetect integration in `get_hallucination_detector`.** Import the class inside the cached function.
    - *Done when* `composition.py` has no top-level import from `rag_sdk.integrations.lettucedetect`.
- [ ] **3. Confirm that `import rag_server.main` loads no torch.** Run the command below. It must print `False False False`.
    - *Done when* `uv run python -c "import sys, rag_server.main; print(*(m in sys.modules for m in ('torch','sentence_transformers','lettucedetect')))"` prints `False False False`.

> [!WARNING]
> Search for other top-level importers before step 3. If step 3 prints `True`, run `python -X importtime` and defer the next importer the same way.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/providers/factory.py`

```diff
// apps/server/src/rag_server/application/providers/factory.py
-from rag_sdk.integrations.sentence_transformers.cross_encoder_reranker import (
-    CrossEncoderReranker,
-)
-from rag_sdk.integrations.sentence_transformers.embedding_model import (
-    SentenceTransformersEmbeddingModel,
-)
 ...
     def build_reranker(
         self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
     ) -> Reranker:
         if credentials.connection.provider_type is ProviderType.LOCAL:
+            # Deferred so torch loads only when a local reranker is built, not at server start.
+            from rag_sdk.integrations.sentence_transformers.cross_encoder_reranker import (  # noqa: PLC0415
+                CrossEncoderReranker,
+            )
+
             return CrossEncoderReranker(model_name=model, tracing=tracing)
 ...
     def _local_embedding_model(self, model: str, tracing: TracingRuntime | None) -> EmbeddingModel:
+        from rag_sdk.integrations.sentence_transformers.embedding_model import (  # noqa: PLC0415
+            SentenceTransformersEmbeddingModel,
+        )
+
         spec = local_model_spec(model)
```

> [!DECISION]
> Defer in the server, not in `rag_sdk`. The server already defers its integration imports this way. Strict pyright in `rag_sdk` would need `TYPE_CHECKING`, which the repository does not use.

### `apps/server/src/rag_server/composition.py`

```diff
// apps/server/src/rag_server/composition.py
-from rag_sdk.integrations.lettucedetect.hallucination_detector import (
-    LettuceDetectHallucinationDetector,
-)
 ...
 @lru_cache
 def get_hallucination_detector() -> HallucinationDetector:
+    # Deferred so torch loads only when an answer is checked, not at server start.
+    from rag_sdk.integrations.lettucedetect.hallucination_detector import (  # noqa: PLC0415
+        LettuceDetectHallucinationDetector,
+    )
+
     return LettuceDetectHallucinationDetector(
         model_name=get_settings().hallucination_detector_model, tracing=get_tracing()
     )
```

> [!WARNING]
> Keep the `HallucinationDetector` return annotation. It comes from the vendor-neutral `rag_sdk.evaluation` family, which does not import torch.
