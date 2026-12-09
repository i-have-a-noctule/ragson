# SDK batch clients: OpenAI, Azure and OpenRouter

| | |
|---|---|
| **What changes** | Two clients send embedding batches to OpenAI, Azure OpenAI and OpenRouter. |
| **Who notices** | Nobody (internal). The server adapters build them. |
| **Files** | 2 new · 2 edited · 0 deleted |
| **Depends on** | [SDK embedding batch contract](../01-sdk-batch-contract/spec.md) |

## Today → Proposed

**Today.** `integrations/litellm` and `integrations/openrouter` embed only through synchronous calls.

**Proposed.** `LiteLLMEmbeddingBatchClient` uses litellm files and batches for `openai` and `azure`. `OpenRouterEmbeddingBatchClient` uses the OpenRouter `/api/v1/batches` API over httpx.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/embedding_batch_client.py` | `NEW` | `+130` | `LiteLLMEmbeddingBatchClient`: JSONL file, `create_batch`, `retrieve_batch`, `file_content`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/error_translation.py` | `EDIT` | `~+15` | Translate litellm errors into batch errors. Auth errors map to `EmbeddingBatchAuthenticationError`. |
| `packages/rag-sdk/src/rag_sdk/integrations/openrouter/embedding_batch_client.py` | `NEW` | `+140` | `OpenRouterEmbeddingBatchClient`: inline requests, status, paged results. |
| `packages/rag-sdk/src/rag_sdk/integrations/openrouter/schemas.py` | `EDIT` | `~+40` | Response models for the batch, the status and the result rows. |

## Steps

### Unit 2 — `feat(litellm): add the openai and azure embedding batch client`

- [ ] **1. Build the input file.** Pack items into lines of at most `texts_per_request` texts. Set `custom_id` to the line index and keep the item ids of each line in `provider_data`.
    - *Done when* one line is `{"custom_id", "method": "POST", "url": "/v1/embeddings", "body": {"model", "input": [...]}}`.
- [ ] **2. Submit.** Call `litellm.create_file(purpose="batch")`, then `litellm.create_batch(endpoint="/v1/embeddings", completion_window="24h")` with the connection call arguments.
    - *Done when* the handle holds `batch_id` and `input_file_id`.
- [ ] **3. Poll.** Call `litellm.retrieve_batch`. Map the OpenAI states to `EmbeddingBatchState`. Use `request_counts` for `done` and `total`.
    - *Done when* "validating" and "finalizing" map to "in_progress".
- [ ] **4. Read the outcome.** Read `output_file_id` with `litellm.file_content`. Map each line back to its item ids. Add the lines of `error_file_id` to `failed_item_ids`.
    - *Done when* a partial batch returns vectors and failed ids together.
- [ ] **5. Price the usage.** Sum `prompt_tokens`. Price them with `input_cost_per_token_batches` of the litellm cost map, else `cost_usd=None`.
    - *Done when* a model without a batch price reports `None`, not the synchronous price.

### Unit 3 — `feat(openrouter): add the openrouter embedding batch client`

- [ ] **6. Submit.** POST `/api/v1/batches` with `endpoint`, `model`, `completion_window` first, then `requests`. Send no `input_type` and no `provider`.
    - *Done when* the JSON key order puts `requests` last.
- [ ] **7. Poll.** GET `/api/v1/batches/{id}`. Map the OpenRouter states the same way as step 3.
    - *Done when* a 409 or 410 maps to a clear status or error.
- [ ] **8. Read the outcome.** Page `GET /api/v1/batches/{id}/results` with `cursor` until `has_more` is false. Match rows on `custom_id`, not on order.
    - *Done when* rows with `error` go to `failed_item_ids`.
- [ ] **9. Report the cost.** Use the batch-level `usage.cost` as `cost_usd`.
    - *Done when* the outcome usage equals the batch usage.

> [!WARNING]
> Reuse the retry and redaction helpers of each integration. Never log the API key or the request body.

## Changes

> [!NOTE]
> Pseudocode level. Hunks show the signatures only.

### `packages/rag-sdk/src/rag_sdk/integrations/litellm/embedding_batch_client.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/integrations/litellm/embedding_batch_client.py
@@ -0,0 +1,130 @@
+class LiteLLMEmbeddingBatchClient(EmbeddingBatchClient):
+    name: ClassVar = EmbeddingBatchClientName.LITELLM
+    max_items_per_batch: ClassVar[int] = 50_000
+
+    def __init__(self, *, call_arguments: LiteLLMCallArguments, display_model_name: str,
+                 batch_provider: Literal["openai", "azure"], texts_per_request: int,
+                 max_attempts: int, random_seed: int, tracing: TracingRuntime | None = None) -> None: ...
+
+    @override
+    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...
+    @override
+    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...
+    @override
+    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome: ...
```

### `packages/rag-sdk/src/rag_sdk/integrations/openrouter/embedding_batch_client.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/integrations/openrouter/embedding_batch_client.py
@@ -0,0 +1,140 @@
+class OpenRouterEmbeddingBatchClient(EmbeddingBatchClient):
+    name: ClassVar = EmbeddingBatchClientName.OPENROUTER
+    max_items_per_batch: ClassVar[int] = 50_000
+
+    def __init__(self, *, api_key: SecretStr, base_url: str, model: str,
+                 texts_per_request: int, timeout_seconds: float,
+                 tracing: TracingRuntime | None = None) -> None: ...
+
+    @override
+    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle: ...
+    @override
+    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus: ...
+    @override
+    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome: ...
```

> [!DECISION]
> Azure needs a "Global Batch" deployment. Do not detect it. The submit rejection becomes `EmbeddingBatchRejectedError`, and the pipeline falls back.
