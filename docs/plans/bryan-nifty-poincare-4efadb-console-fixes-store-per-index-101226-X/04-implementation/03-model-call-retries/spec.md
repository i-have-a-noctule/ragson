# Model call retries

| | |
|---|---|
| **What changes** | The attempts per model call become an app setting on the Models screen and a per-experiment override. A rate limit waits up to 30 s. |
| **Who notices** | Users who hit rate limits in experiments. |
| **Files** | 7 new · 16 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** Every LiteLLM call retries `PROVIDER_MAX_ATTEMPTS` times (env only, default 3). A rate limit without Retry-After waits 1, 2, 4, 8 s. The experiment records `provider_max_attempts`, but no call reads it.

**Proposed.** The Models screen sets the app default. New experiment can override it (1 means no retry). A rate limit waits 2, 4, 8, 16, 30 s. The recorded value is the value the calls used.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/core/call_attempts.py` | `NEW` | `+34` | `CallAttempts` source and the `overridden_call_attempts` context manager. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/retries.py` | `EDIT` | `+17 −6` | Reads attempts from `CallAttempts`; longer backoff for a rate limit. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/{language_model,embedding_model,reranker,decision_model,embedding_batch_client}.py` | `EDIT` | `~+10 −10` | `max_attempts: int` becomes `call_attempts: CallAttempts`. |
| `packages/rag-sdk/src/rag_sdk/integrations/{openrouter,vercel_ai_gateway}/*.py` | `EDIT` | `~+8 −8` | Same change in the httpx loops. The batch submit stays at one attempt. |
| `packages/rag-sdk/tests/test_call_attempts.py` | `NEW` | `~+50` | Override, nesting, worker thread propagation, backoff values. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py` | `EDIT` | `~+6` | `APP_SETTINGS` table (`name`, `value`, `updated_at`). |
| `apps/server/src/rag_server/infrastructure/app_database/{base,schemas}.py` | `EDIT` | `~+30` | `AppSettingStore` ABC and record. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_settings.py` | `NEW` | `~+45` | `SqlAppSettingStore` with upsert. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_database.py` | `EDIT` | `~+6` | Wires the store. |
| `apps/server/src/rag_server/application/providers/call_settings.py` | `NEW` | `~+55` | `ModelCallSettingsService`: reads, caches and saves the attempts. |
| `apps/server/src/rag_server/application/providers/factory.py` and `adapters/*.py` | `EDIT` | `~+12 −12` | Pass the shared `CallAttempts` instead of the settings value. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+20 −4` | Builds the service and `CallAttempts`; `get_execution_tuning` reads the service. |
| `apps/server/src/rag_server/api/providers/{router,schemas}.py` | `EDIT` | `~+40` | `GET` and `PUT /providers/call-settings`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `+3 −0` | `ExperimentRequest.provider_max_attempts`. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `+9 −5` | Applies the override to `ExecutionTuning`. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `~+6 −2` | Runs each case inside `overridden_call_attempts`. |
| `apps/server/src/rag_server/api/experiments/{router,schemas}.py` | `EDIT` | `~+6` | `ExecutionDefaults` gets the attempts and their maximum. |
| `apps/server/tests/test_model_call_settings.py` | `NEW` | `~+60` | API round trip and the experiment override. |
| `apps/web-frontend-ui/src/features/providers/{api,model,ui}/…` | `EDIT` | `~+90` | Query, mutation, `ModelCallsSection` in the Default models tab. |
| `apps/web-frontend-ui/src/features/experiments/model/call-attempts.ts` | `NEW` | `~+30` | `readCallAttempts`, `callAttemptsOverride` (copy of `parallel-runs.ts`). |
| `apps/web-frontend-ui/src/features/experiments/model/call-attempts.test.ts` | `NEW` | `~+40` | Tests of the two helpers. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentForm.tsx` and `model/experiment-requests.ts` | `EDIT` | `~+35 −2` | Second `NumberSetting` in Advanced; the request sends the override. |
| `.env.example` | `EDIT` | `~+2 −1` | Says `PROVIDER_MAX_ATTEMPTS` is the start value of the Models screen setting. |

## What the user sees

```text
MODELS · Default models tab (end)              NEW EXPERIMENT · step 1
──────────────────────────────────             ▸ Advanced: parallel runs and retries
⟳ Model calls                                    Parallel runs            [ − 8 + ]
  Attempts per model call   [ − 3 + ]            Attempts per model call  [ − 3 + ]  Restore
  1 means no retry. Rate limits wait             From 1 to 10. Default from Models.
  up to 30 s between attempts.
```

## Steps

### Unit 1 — `feat(sdk): read model call attempts at call time and wait longer on rate limits`

- [ ] **1. Add the attempts source.** Create `CallAttempts` and `overridden_call_attempts` in `rag_sdk/core/call_attempts.py`.
    - *Done when* a test reads the override inside the context and the default outside it.
- [ ] **2. Use it in every retry loop.** Replace `max_attempts: int` with `call_attempts: CallAttempts` in the LiteLLM, OpenRouter and Vercel AI Gateway classes.
    - *Done when* `make test-sdk` passes.
- [ ] **3. Add the rate-limit backoff.** A `RateLimitError` without Retry-After waits `min(2 ** attempt, 30)` plus jitter.
    - *Done when* a test reads 2, 4, 8, 16, 30 for attempts 1 to 5.

> [!WARNING]
> Keep the OpenRouter batch submit at one attempt. A retry after a lost response can pay twice.

### Unit 2 — `feat(providers): save the attempts per model call in the app database`

- [ ] **4. Add the app settings table and store.** Add `APP_SETTINGS` and `SqlAppSettingStore`, as `mcp_clients` does.
    - *Done when* a store test saves and reads `model_call_attempts` on SQLite.
- [ ] **5. Add the service and the endpoints.** `ModelCallSettingsService` falls back to `PROVIDER_MAX_ATTEMPTS`. Add `GET` and `PUT /providers/call-settings`.
    - *Done when* `PUT` with 5 makes the next built model use 5 attempts without a restart.
- [ ] **6. Feed the factory and the execution tuning.** The factory passes one shared `CallAttempts` whose default reads the service. `get_execution_tuning` reads the service, not the settings.
    - *Done when* a new experiment records the saved value in `execution_tuning.provider_max_attempts`.

### Unit 3 — `feat(experiments): override the attempts per model call for one experiment`

- [ ] **7. Accept the override.** Add `provider_max_attempts: int | None` to `ExperimentRequest` and apply it in `plan_experiment_execution`.
    - *Done when* the stored experiment shows the override.
- [ ] **8. Apply it to every call of the experiment.** Wrap `_run_and_evaluate` and `_reevaluate_run` in `overridden_call_attempts(tuning.provider_max_attempts)`.
    - *Done when* a server test with a fake failing model counts the override as the call count.

> [!WARNING]
> Verify that `run_in_worker` copies the context into the worker thread. If it does not, wrap the call in `contextvars.copy_context().run`. Without it the override does not reach the model.

### Unit 4 — `feat(web): edit the attempts per model call on Models and New experiment`

- [ ] **9. Regenerate the wire types.** Run `pnpm generate:api`.
    - *Done when* `pnpm check` passes.
- [ ] **10. Add the Model calls section.** At the end of the Default models tab, add a `Section` with a `NumberSetting` that saves through `PUT /providers/call-settings`.
    - *Done when* the value survives a reload.
- [ ] **11. Add the experiment override.** Rename the collapsible to "Advanced: parallel runs and retries". Add the second `NumberSetting` with `call-attempts.ts`.
    - *Done when* the request body holds `provider_max_attempts` only when the value differs from the default.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/core/call_attempts.py` (new)

```python
_attempts_override: ContextVar[int | None] = ContextVar("model_call_attempts", default=None)


class CallAttempts:
    """The attempts per model call: an experiment override first, then the app default."""

    def __init__(self, *, default: Callable[[], int]) -> None:
        self._default = default

    def current(self) -> int:
        override = _attempts_override.get()
        return override if override is not None else self._default()

    @classmethod
    def fixed(cls, attempts: int) -> "CallAttempts":
        return cls(default=lambda: attempts)


@contextmanager
def overridden_call_attempts(attempts: int) -> Iterator[None]:
    token = _attempts_override.set(attempts)
    try:
        yield
    finally:
        _attempts_override.reset(token)
```

### `packages/rag-sdk/src/rag_sdk/integrations/litellm/retries.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/integrations/litellm/retries.py
+++ b/packages/rag-sdk/src/rag_sdk/integrations/litellm/retries.py
@@ -14,3 +14,4 @@
 MAXIMUM_BACKOFF_SECONDS = 8
+MAXIMUM_RATE_LIMIT_BACKOFF_SECONDS = 30
 MAXIMUM_JITTER_SECONDS = 0.25
 
@@ -29,3 +30,8 @@ def _retryable_errors() -> tuple[type[Exception], ...]:
 def backoff_seconds(attempt: int, jitter: random.Random) -> float:
     exponential_backoff = min(2 ** (attempt - 1), MAXIMUM_BACKOFF_SECONDS)
     return exponential_backoff + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)
+
+
+def rate_limit_backoff_seconds(attempt: int, jitter: random.Random) -> float:
+    exponential_backoff = min(2**attempt, MAXIMUM_RATE_LIMIT_BACKOFF_SECONDS)
+    return exponential_backoff + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)
 
@@ -40,17 +46,21 @@ def _retry_after_seconds(error: Exception) -> float | None:
 def call_with_retries[ResultT](
-    operation: Callable[[], ResultT], *, max_attempts: int, random_seed: int
+    operation: Callable[[], ResultT], *, call_attempts: CallAttempts, random_seed: int
 ) -> ResultT:
     retryable_errors = _retryable_errors()
+    rate_limit_error = get_litellm().RateLimitError
     # Parallel runs share one seed; the thread id keeps their rate-limit retries from lining up.
     jitter = random.Random(random_seed + threading.get_ident())
-    for attempt in range(1, max_attempts):
+    for attempt in range(1, call_attempts.current()):
         try:
             return operation()
         except retryable_errors as error:
             requested_wait_seconds = _retry_after_seconds(error)
-            time.sleep(
-                requested_wait_seconds
-                if requested_wait_seconds is not None
-                else backoff_seconds(attempt, jitter)
-            )
+            if requested_wait_seconds is None:
+                backoff = (
+                    rate_limit_backoff_seconds
+                    if isinstance(error, rate_limit_error)
+                    else backoff_seconds
+                )
+                requested_wait_seconds = backoff(attempt, jitter)
+            time.sleep(requested_wait_seconds)
     return operation()
```

> [!DECISION]
> Read the attempts at call time through a context variable. The factory caches models per role key, so a value baked in at build time cannot follow the Models screen or an experiment override.

### `apps/server/src/rag_server/application/jobs/contenders.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/contenders.py
+++ b/apps/server/src/rag_server/application/jobs/contenders.py
@@ -69,5 +69,9 @@ def plan_experiment_execution(
     execution_tuning = shared_execution.execution_tuning
-    if request.max_concurrent_runs is not None:
-        execution_tuning = execution_tuning.model_copy(
-            update={"max_concurrent_runs": request.max_concurrent_runs}
-        )
+    tuning_overrides = {
+        "max_concurrent_runs": request.max_concurrent_runs,
+        "provider_max_attempts": request.provider_max_attempts,
+    }
+    execution_tuning = execution_tuning.model_copy(
+        update={name: value for name, value in tuning_overrides.items() if value is not None}
+    )
     return ExperimentExecution(
```

## Contracts

```python
class ModelCallSettings(BaseModel):          # GET /providers/call-settings
    attempts_per_call: int                   # saved value, or PROVIDER_MAX_ATTEMPTS
    default_attempts_per_call: int           # PROVIDER_MAX_ATTEMPTS
    maximum_attempts_per_call: int = 10

class ModelCallSettingsUpdate(BaseModel):    # PUT /providers/call-settings
    attempts_per_call: int = Field(ge=1, le=10)

class ExperimentRequest(BaseModel):
    ...
    provider_max_attempts: int | None = Field(default=None, ge=1, le=10)

class ExecutionDefaults(BaseModel):
    max_concurrent_runs: int
    maximum_concurrent_runs: int
    provider_max_attempts: int
    maximum_provider_max_attempts: int
```
