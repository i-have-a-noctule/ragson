# Re-score

| | |
|---|---|
| **What changes** | A finished experiment can be scored again from its stored answers, with the current metrics and judge. |
| **Who notices** | The person who reads an old experiment: a Re-score button fills the new columns without new pipeline runs. |
| **Files** | 0 new · 8 edited · 0 deleted |
| **Depends on** | [Scorecard statistics](../03-scorecard-statistics/spec.md) (`_finished_scoring`, `rescored_at`) |

## Today → Proposed

**Today.** No endpoint evaluates stored answers again. A new metric appears only on experiments that run after it.

**Proposed.** `POST /experiments/{id}/rescore` re-evaluates every run that has a `result`. The job runs in the `JobRegistry`, so `GET /experiments/{id}` shows the progress. The stored experiment changes only when the job ends without an error.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `+64 −0` | `submit_rescore_job` and `_rescore_experiment`. |
| `apps/server/src/rag_server/application/jobs/errors.py` | `EDIT` | `~+6 −0` | `ExperimentNotRescorableError` for an experiment that is running or has no stored answers. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `+18 −0` | The `POST /{experiment_id}/rescore` route, status 202. |
| `apps/server/src/rag_server/api/experiments/dependencies.py` | `EDIT` | `~+20 −0` | `get_rescore_evaluator` resolves the evaluator from the shared selections of the experiment. Maps the new error to 409. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+30 −0` | Generated with `pnpm generate:api`. |
| `apps/web-frontend-ui/src/features/experiments/api/experiment-mutations.ts` | `EDIT` | `~+18 −0` | `useRescoreExperiment`, which invalidates `['experiments']`. |
| `apps/web-frontend-ui/src/features/experiments/api/experiment-queries.ts` | `EDIT` | `~+2 −1` | The detail query polls while the status is `running`, also after a re-score starts. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `~+16 −0` | The Re-score button in the `PageHeader` actions and the "Re-scored" tag. |

## What the user sees

```text
BEFORE                                         AFTER
┌[⚗] Nightly sweep ─────────── (Compare)┐      ┌[⚗] Nightly sweep ───── (Compare) (↻ Re-score)┐
│ completed · 40 questions · 3 contenders│      │ completed · re-scored 7 Dec · judge jev a1b2c3│
└────────────────────────────────────────┘      └───────────────────────────────────────────────┘
Old experiments show empty new columns.         Re-score runs the judge and metrics on stored answers.
```

## Steps

### Unit 6 — `feat(experiments): rescore a finished experiment from stored answers`

- [x] **1. Add the error.** Add `ExperimentNotRescorableError(experiment_id, reason)` to the jobs errors. Map it to HTTP 409 in `experiment_errors_to_http`.
    - *Done when* a re-score of a running experiment returns 409 with the reason.
- [x] **2. Write `_rescore_experiment`.** Make a deep copy of the experiment. Evaluate every run of the copy that has a `result`, inside the run semaphore. Then call `_record_agreement` per case and `_finished_scoring`. Set `rescored_at` and save.
    - *Done when* a re-scored experiment has the new metric names in its scorecards and a new `judge` record.
- [x] **3. Keep the old data on failure.** Write the copy into the tracked experiment only at the end. If the job raises, log `experiment_rescore_failed` and keep the old evaluations.
    - *Done when* a judge that raises on every call leaves the stored payload unchanged.

> [!WARNING]
> Do not reuse `_run_and_evaluate`. It runs the pipeline again. Call `_evaluate_run` on the stored `result` only.

- [x] **4. Add the route.** `POST /experiments/{experiment_id}/rescore` loads the experiment, checks it, and calls `submit_rescore_job`. It returns an `ExperimentSubmission` with status 202.
    - *Done when* `curl -X POST .../rescore` returns 202 and the status URL of the experiment.
- [x] **5. Regenerate the wire types.** Run `pnpm generate:api`.
    - *Done when* `make check-api-contract` passes.

### Unit 7 — `feat(experiments): add a re-score action to the result screen`

- [x] **6. Add the mutation.** `useRescoreExperiment(experimentId)` calls the endpoint and invalidates `['experiments']`.
    - *Done when* the detail query refetches after the call and polls while the status is `running`.
- [x] **7. Add the button.** Put a `secondary` Button with the `RefreshCw` icon, labelled "Re-score", in the `PageHeader` actions. Disable it while the experiment is active. Show a "Re-scored {date}" tag when `rescored_at` is set.
    - *Done when* the button starts a re-score and the status pill shows "running" until it ends.

> [!NOTE]
> Rung: `secondary`, the main action of the header region on this level 2 screen. Compare stays the `quiet` action next to it. The screen has no `primary` button.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/jobs/service.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/service.py
+++ b/apps/server/src/rag_server/application/jobs/service.py
@@ -504,0 +505,64 @@ def submit_experiment_job(
+RESCORABLE_STATUSES = frozenset({JobStatus.COMPLETED, JobStatus.FAILED})
+
+
+def submit_rescore_job(
+    experiment: Experiment,
+    execution: ExperimentExecution,
+    experiments_registry: JobRegistry[Experiment],
+    store: ExperimentStore,
+) -> Experiment:
+    if experiment.status not in RESCORABLE_STATUSES:
+        raise ExperimentNotRescorableError(experiment.experiment_id, "it is still running")
+    if not any(run.result for case_result in experiment.cases for run in case_result.runs):
+        raise ExperimentNotRescorableError(experiment.experiment_id, "it has no stored answers")
+    finished_status = experiment.status
+    visible = experiment.model_copy(update={"status": JobStatus.RUNNING})
+    experiments_registry.track(
+        visible.experiment_id,
+        visible,
+        _rescore_experiment(visible, finished_status, execution, store),
+    )
+    return visible
+
+
+async def _rescore_experiment(
+    visible: Experiment,
+    finished_status: JobStatus,
+    execution: ExperimentExecution,
+    store: ExperimentStore,
+) -> None:
+    rescored = visible.model_copy(deep=True)
+    run_slots = asyncio.Semaphore(execution.execution_tuning.max_concurrent_runs)
+
+    async def rescore_run(run: StrategyRun, result: RAGResult, case: EvaluationCase) -> None:
+        async with run_slots:
+            run.evaluation, run.evaluation_error = None, None
+            await _evaluate_run(run, result, case, execution, rescored.experiment_id)
+
+    try:
+        async with asyncio.TaskGroup() as task_group:
+            for case_result in rescored.cases:
+                for run in case_result.runs:
+                    if run.result is not None:
+                        task_group.create_task(rescore_run(run, run.result, case_result.case))
+        for case_result in rescored.cases:
+            _record_agreement(case_result.runs, execution)
+        _finished_scoring(rescored, execution)
+        visible.cases = rescored.cases
+        visible.scorecards = rescored.scorecards
+        visible.calibration = rescored.calibration
+        visible.judge = rescored.judge
+        visible.rescored_at = datetime.now(UTC)
+    except* RagSdkError:
+        logger.exception("experiment_rescore_failed", experiment_id=visible.experiment_id)
+    finally:
+        visible.status = finished_status
+        store.save(stored_experiment(visible))
```

> [!DECISION]
> The judge and the embedding model come from the current shared selections of the experiment (`experiment.provider_selections`), resolved again. A re-score after a change of the judge default uses the new judge, and `Experiment.judge` records it.

> [!WARNING]
> Check the signature of `JobRegistry.track` before you write this call. The exploration did not confirm that it accepts an existing id. If it refuses an existing id, add a `retrack` method that replaces the finished entry.

### `apps/server/src/rag_server/api/experiments/router.py`

```diff
--- a/apps/server/src/rag_server/api/experiments/router.py
+++ b/apps/server/src/rag_server/api/experiments/router.py
@@ -128,0 +129,18 @@ def get_experiment(
+@router.post(
+    "/{experiment_id}/rescore",
+    response_model=ExperimentSubmission,
+    status_code=status.HTTP_202_ACCEPTED,
+)
+def rescore_experiment(
+    experiment_id: str,
+    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
+    store: ExperimentStore = Depends(get_experiment_store),
+    execution: ExperimentExecution = Depends(get_rescore_execution),
+) -> ExperimentSubmission:
+    with experiment_errors_to_http():
+        experiment = load_experiment(experiments_registry, store, experiment_id)
+        rescoring = submit_rescore_job(experiment, execution, experiments_registry, store)
+    return _submission(rescoring)
```

## Contracts

```text
POST /experiments/{experiment_id}/rescore
  202 → ExperimentSubmission { experiment_id, name, status: "running", status_url }
  404 → the experiment does not exist
  409 → ExperimentNotRescorableError: running, or no stored answers
```
