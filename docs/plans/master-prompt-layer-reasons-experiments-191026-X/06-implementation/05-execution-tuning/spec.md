# Execution Tuning Implementation

## Overview

Frozen `ExecutionTuning` DTO built from Settings, recorded on experiment records, with two live effects: seeded retry jitter and calibration, and bounded evaluation run concurrency.

## Files to Modify/Create

- `packages/rag-server/src/rag_server/application/execution/schemas.py` — add `ExecutionTuning`
- `packages/rag-server/src/rag_server/config.py` — add `execution_random_seed: int = 20261016` and `evaluation_max_concurrent_runs: int = Field(default=1, ge=1, le=8)`
- `packages/rag-server/src/rag_server/composition.py` — `get_execution_tuning() -> ExecutionTuning` (cached) reading Settings
- `packages/rag-sdk/src/rag_sdk/integrations/litellm/retries.py` — seeded jitter
- `packages/rag-sdk/src/rag_sdk/integrations/litellm/{language_model,embedding_model,reranker,decision_model}.py` — thread `random_seed` into `call_with_retries`
- `packages/rag-sdk/src/rag_sdk/integrations/litellm/schemas.py` + `packages/rag-server/src/rag_server/application/providers/{factory,call_arguments}.py` — `random_seed` flows through construction (models already receive `max_attempts`)
- `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py` — `build_calibration(scored_answers, *, random_seed: int)`; delete the `BOOTSTRAP_SEED` constant (default value moves to Settings)
- `packages/rag-server/src/rag_server/application/jobs/service.py` — semaphore in `run_batch_job`; pass seed to `build_calibration`

## Implementation Guidelines

```python
# application/execution/schemas.py
class ExecutionTuning(FrozenModel):
    request_timeout_seconds: float
    provider_max_attempts: int
    max_concurrent_runs: int = 1
    random_seed: int
```

```python
# composition.py
@lru_cache
def get_execution_tuning() -> ExecutionTuning:
    settings = get_settings()
    return ExecutionTuning(
        request_timeout_seconds=settings.provider_request_timeout_seconds,
        provider_max_attempts=settings.provider_max_attempts,
        max_concurrent_runs=settings.evaluation_max_concurrent_runs,
        random_seed=settings.execution_random_seed,
    )
```

Seeded jitter — `retries.py`: replace module-level `random.uniform` usage with an instance `random.Random` seeded per component:

```python
def call_with_retries(
    operation: Callable[[], T],
    *,
    max_attempts: int,
    random_seed: int,
) -> T:
    jitter = random.Random(random_seed)
    ...
    time.sleep(backoff_seconds(attempt, jitter))
```

`backoff_seconds(attempt, jitter)` keeps today's `min(2 ** (attempt - 1), MAXIMUM_BACKOFF_SECONDS) + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)` formula. Each LiteLLM model constructor gains `random_seed: int` (keyword-only, alongside `max_attempts`), defaulting to the constant value `20261016` so SDK users are unaffected; the server factory passes `settings.execution_random_seed` through `ProviderFactory`.

Calibration: `build_calibration(scored_answers, *, random_seed)` constructs `random.Random(random_seed)` for the bootstrap (replacing `random.Random(BOOTSTRAP_SEED)`); the sole caller (`jobs/service.py:289`) passes `tuning.random_seed`.

Concurrency in `run_batch_job` — runs stay a `for` loop but each iteration awaits through a shared semaphore:

```python
run_gate = asyncio.Semaphore(execution_tuning.max_concurrent_runs)

async def _guarded_run(run: StrategyRun) -> StrategyRun:
    async with run_gate:
        return await _execute_run(...)

job.runs = await asyncio.gather(*(_guarded_run(run) for run in job.runs))
```

With `max_concurrent_runs == 1` this preserves today's sequential behavior exactly (semaphore of 1, single task at a time). `embedding_warm_up_ms` recording stays before the gather. `ExecutionTuning` reaches `run_batch_job` through `BatchExecution` (add field `execution_tuning: ExecutionTuning` to the dataclass; `composition.get_batch_execution` populates it).

## Dependencies

`asyncio`, `random` stdlib only. No new packages.

## Integration Notes

- `EvaluationJob`/`Experiment` records store `execution_tuning` (module 06 consumes the field).
- The warm-up + gather ordering keeps tracing `session_id` semantics (one session per job) intact; per-run tracing is unaffected by concurrency.
- Do not introduce concurrency into `POST /rag/execute` (single query) — only batch/evaluation jobs.
