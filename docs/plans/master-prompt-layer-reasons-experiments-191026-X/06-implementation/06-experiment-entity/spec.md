# Experiment Entity Implementation

## Overview

Named, persisted, comparable evaluations: `Experiment` records bind dataset + strategies + parameters + provider selections + tuning + full results; a store port persists them (SQL + Mongo); four API endpoints expose them including a comparison view.

## Files to Modify/Create

- `packages/rag-server/src/rag_server/application/jobs/schemas.py` — `Experiment`, `ExperimentSummary`, `ExperimentComparison`, `ScorecardDifference`, `StoredExperiment`; `EvaluationRequest` unchanged
- `packages/rag-server/src/rag_server/application/jobs/errors.py` — `UnknownExperimentError` (mirror `UnknownJobError` shape)
- `packages/rag-server/src/rag_server/infrastructure/app_database/base.py` — `ExperimentStore` ABC
- `packages/rag-server/src/rag_server/infrastructure/app_database/errors.py` — reuse `AppDatabaseOperationError`
- `packages/rag-server/src/rag_server/infrastructure/app_database/sql/tables.py` — `experiments` table
- `packages/rag-server/src/rag_server/infrastructure/app_database/sql/experiments.py` (new) — SQL store
- `packages/rag-server/src/rag_server/infrastructure/app_database/mongo/experiments.py` (new) — Mongo store
- `packages/rag-server/src/rag_server/application/jobs/service.py` — `submit_experiment_job`, experiment run flow, comparison builder
- `packages/rag-server/src/rag_server/api/experiments/` (new) — `router.py`, `schemas.py`, `dependencies.py`, `__init__.py`
- `packages/rag-server/src/rag_server/main.py` — register router
- `packages/rag-server/src/rag_server/composition.py` — `get_experiment_store`, `get_experiments_registry` (`app.state.experiments = JobRegistry[Experiment]()`)

## Implementation Guidelines

**Schemas** — exact shapes as in `03-design.md`. `Experiment` mirrors `EvaluationJob` fields plus `name`, `parameters: StrategyParameterSet`, `provider_selections: ProviderSelections`, `execution_tuning: ExecutionTuning`; `cases: list[EvaluationCaseResult]` (same per-case structure: case + `StrategyRun` list). `ExperimentRequest` (api/experiments/schemas.py) = `EvaluationRequest` fields + `name: str = Field(min_length=1, max_length=120)`.

**Store port** — mirror `ExecutionHistoryStore` exactly:

```python
class ExperimentStore(ABC):
    def save(self, experiment: StoredExperiment) -> None: ...
    def get(self, experiment_id: str) -> Experiment: ...        # raises UnknownExperimentError
    def list_summaries(self, limit: int) -> list[ExperimentSummary]: ...
    def iter_all(self) -> Iterator[StoredExperiment]: ...
```

SQL table: `experiments(experiment_id TEXT PK, name TEXT, dataset_id TEXT, status TEXT, strategies TEXT (JSON array), created_at TEXT INDEX DESC, finished_at TEXT, payload TEXT)`; upsert via the existing `upsert.py` helper; summaries via the same projection pattern as `sql/history.py`. Mongo: collection `experiments`, `_id = experiment_id`, document = summary fields + `payload` payload_json; `created_at` descending index.

**Run flow** — `submit_experiment_job(registry, experiments_registry, request, dataset, cases, execution, store)`:
1. Same planning as `submit_evaluation_job` (`plan_case_batches`), `experiment_id = uuid4().hex`.
2. Build `Experiment(...)` with `status=PENDING`, `parameters=request.parameters`, `provider_selections=request.providers`, `execution_tuning=execution.execution_tuning`.
3. Track the coroutine in a dedicated `JobRegistry[Experiment]`; inside it, reuse the same loop as `run_evaluation_job` (case batches → scorecards → calibration with `execution_tuning.random_seed`), then `store.save(...)` with the completed record (payload = full `Experiment.model_dump_json()`), mirroring `record_evaluation`'s finally-settle (`_fail_if_unfinished` pattern) so a crashed experiment persists as FAILED.
4. Submission response: `ExperimentSubmission(experiment_id, name, status, status_url="/experiments/{experiment_id}")`.

Refactor note: extract the shared run-loop body from `run_evaluation_job` into a private helper both flows call (the only difference is the record type being mutated) — do not duplicate 60 lines.

**Comparison** — `build_experiment_comparison(baseline: Experiment, comparison: Experiment) -> ExperimentComparison`: match scorecards on `(strategy, index_id)`; `metric_deltas[metric] = comparison_mean - baseline_mean` (rounded to 4 decimals); scorecards without a match are omitted. Place it in `application/jobs/service.py` next to scorecard helpers.

**Endpoints** (`api/experiments/router.py`, prefix `/experiments`):

```python
POST /experiments                 → 202 ExperimentSubmission   # name + EvaluationRequest fields
GET  /experiments?limit=50        → list[ExperimentSummary]     # limit 1–200, newest first
GET  /experiments/{experiment_id} → Experiment                  # 404 UnknownExperimentError
GET  /experiments/{experiment_id}/comparison?baseline_experiment_id=… → ExperimentComparison
```

The comparison endpoint treats the path id as the "comparison" side and the query param as baseline (both 404 on unknown). Status/registry flow: while running, `GET /experiments/{id}` reads the in-memory registry; once persisted, reads the store (registry first, store fallback — same dual-read simplicity as evaluations plus durability).

**History**: experiments do NOT add a new `executions` kind — they are their own store. `ExecutionSummary` is untouched.

## Dependencies

Modules 04 (StrategyRun) and 05 (ExecutionTuning) land first. `ProviderSelections` from `application/providers/role_schemas.py`.

## Integration Notes

- Durability is the headline: `parameters` and `provider_selections` make every persisted experiment replayable — `RAGQuery(query, strategy, knowledge_base_ids, index_id, parameters=experiment.parameters)` reconstructs any run.
- `POST /evaluations` keeps working unchanged (it now shares the extracted run loop); only `POST /experiments` persists the new record type.
- Structured logging on lifecycle events: `logger.info("experiment_submitted", experiment_id=…, name=…, dataset_id=…)`, `experiment_completed` / `experiment_failed` with the same keys.
