# Server providers: batch capability and client construction

| | |
|---|---|
| **What changes** | The server knows which provider types have an embedding Batch API and builds their batch client. |
| **Who notices** | Nobody (internal). |
| **Files** | 0 new · 7 edited · 0 deleted |
| **Depends on** | [SDK batch clients](../02-sdk-batch-clients/spec.md) |

## Today → Proposed

**Today.** `ProviderFactory.embedding_model` builds only a synchronous model. The catalog has no batch information.

**Proposed.** `ProviderTypeSpec.supports_embedding_batches` marks OpenAI, Azure OpenAI and OpenRouter. `ProviderFactory.embedding_batch_client(key)` returns the client of the adapter, or `None`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/catalogs/schemas.py` | `EDIT` | `+1` | `ProviderTypeSpec.supports_embedding_batches: bool = False`. |
| `apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py` | `EDIT` | `~+3` | Set the flag on OPENAI, AZURE_OPENAI and OPENROUTER. |
| `apps/server/src/rag_server/application/providers/adapters/base.py` | `EDIT` | `~+10` | `build_embedding_batch_client` returns `None` by default. |
| `apps/server/src/rag_server/application/providers/adapters/litellm.py` | `EDIT` | `~+20` | Build `LiteLLMEmbeddingBatchClient` when the spec flag is set. |
| `apps/server/src/rag_server/application/providers/adapters/openrouter.py` | `EDIT` | `~+15` | Build `OpenRouterEmbeddingBatchClient`. |
| `apps/server/src/rag_server/application/providers/factory.py` | `EDIT` | `~+15` | `embedding_batch_client(key)`, cached and evicted like `embedding_model`. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+3` | `embedding_batches_enabled`, `embedding_batch_min_chunks`, `embedding_batch_poll_interval_seconds`. |

## Steps

### Unit 5 — `feat(providers): build embedding batch clients for batch-capable providers`

- [ ] **1. Add the catalog flag.** Add the field and set it on the three specs.
    - *Done when* `provider_type_spec(ProviderType.OPENAI).supports_embedding_batches` is true.
- [ ] **2. Add the adapter hook.** Add a non-abstract `build_embedding_batch_client` that returns `None`.
    - *Done when* the local and Vercel adapters return `None` with no change.
- [ ] **3. Build the litellm client.** If the spec flag is set, build it with `litellm_arguments(...)` and `batch_provider` from the routing prefix (`openai` or `azure`).
    - *Done when* Gemini, Mistral and the other litellm types return `None`.
- [ ] **4. Build the OpenRouter client.** Use the credentials and base URL that the OpenRouter adapter already reads.
    - *Done when* the client uses the routed OpenRouter model name.
- [ ] **5. Add the factory method and settings.** If `embedding_batches_enabled` is false, return `None`.
    - *Done when* a connection change evicts the cached batch client.

> [!WARNING]
> Keep the vendor imports inside `rag_sdk.integrations`. The server imports only the client classes.

## Changes

> [!NOTE]
> Pseudocode level. Hunks show the signatures only.

### `apps/server/src/rag_server/application/providers/adapters/base.py`

```diff
--- a/apps/server/src/rag_server/application/providers/adapters/base.py
+++ b/apps/server/src/rag_server/application/providers/adapters/base.py
@@ -48,3 +48,13 @@ class ProviderAdapter
     ) -> EmbeddingModel: ...
 
+    def build_embedding_batch_client(
+        self,
+        credentials: ProviderCredentials,
+        model: str,
+        *,
+        dependencies: ProviderBuildDependencies,
+        tracing: TracingRuntime | None,
+    ) -> EmbeddingBatchClient | None:
+        return None
+
     @abstractmethod
     def build_reranker(
```

### `apps/server/src/rag_server/infrastructure/catalogs/schemas.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/catalogs/schemas.py
+++ b/apps/server/src/rag_server/infrastructure/catalogs/schemas.py
@@ -84,2 +84,3 @@ class ProviderTypeSpec
     supports_live_model_listing: bool = False
+    supports_embedding_batches: bool = False
     user_selectable_capabilities: bool = False
```

> [!DECISION]
> The flag is per provider type. A model that has no batch variant fails at submit, and the pipeline falls back.
