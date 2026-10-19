# Implementation Tasks

## Task Breakdown

### Prompt family (SDK)
- [x] Create `rag_sdk/prompts/` family: `base.py` (`Prompt` ABC, `current_date`), `schemas.py` (`PromptName`, `ExamplePair`), `errors.py` (`PromptError`)
- [x] Add `prompt_name: str | None = None` to `CompletionRequest`; surface in `LanguageModel.complete` generation metadata

### Prompt migration
- [x] `LLMListwiseRerankPrompt` (+ request DTO) in `reranking/`, replace inline prompt in `rerankers/llm_listwise.py`; set `prompt_name` on the completion call
- [x] `EvidenceJudgePrompt` (+ request DTO with evidence attributes) in `reranking/`, replace inline prompt in `rerankers/evidence_judge.py`; set `prompt_name`
- [x] `AnswerPrompt` in `strategies/`, replace `ANSWER_SYSTEM_PROMPT`/`answer_prompt()` in `answer_generator.py`; set `prompt_name`
- [x] `AgentNavigationPrompt`, `AgentNavigationWithoutGraphPrompt`, `ForcedAnswerPrompt` in `strategies/rag_strategies/agentic_prompts.py`; set `prompt_name` on every completion in the agent loop
- [x] `QueryVariantsPrompt` in `retrieval/`, replace `VARIANTS_SYSTEM_PROMPT`/`build_variants_prompt()` in `retrievers/query_expansion.py`; set `prompt_name`

### Metric reasons
- [x] Add `MetricReading` + `MetricValue.reason`; change `Metric._measure` hook to return `MetricReading`; update all 12 metrics with template reasons
- [x] Add `AnswerEvaluation.metric_reasons`; populate in `AnswerEvaluator.evaluate`; keep `record_scores` unchanged

### StrategyRun rename
- [x] Rename `ExperimentRun` → `StrategyRun` (jobs/schemas.py + all references incl. API response models), `ExperimentKey` → `StrategyRunKey` (evaluation/aggregation.py + callers); also `plan_experiment_runs` → `plan_strategy_runs`

### Execution tuning
- [x] Add `ExecutionTuning` to `application/execution/tuning.py`; build in composition from Settings (+ new Settings fields `execution_random_seed`, `evaluation_max_concurrent_runs`)
- [x] Seed retry jitter: `call_with_retries` accepts `random_seed` and builds a seeded `random.Random`; provider factory passes tuning seed
- [x] Thread `random_seed` into `build_calibration` (replace fixed `BOOTSTRAP_SEED` default) — also threaded into `build_scorecards`/`summarize`, which shared the deleted constant
- [x] Bound evaluation/batch run concurrency with `asyncio.Semaphore(max_concurrent_runs)` in `run_batch_job`

### Experiment entity
- [x] `Experiment`, `ExperimentRequest`, `ExperimentComparison`, `ScorecardDifference` schemas in `application/jobs/schemas.py` (kept `EvaluationRequest` unchanged; `ExperimentRequest` extends it with `name` — module 06 spec over the tasks.md wording)
- [x] `ExperimentStore` port + SQL and Mongo implementations; table/collection + `UnknownExperimentError`
- [x] `submit_experiment_job` / experiment run flow in `application/jobs/service.py` (persist parameters, selections, tuning; save record on completion); `app.state.experiments` registry
- [x] `api/experiments/` area: `POST /experiments` (202), `GET /experiments`, `GET /experiments/{experiment_id}`, `GET /experiments/{experiment_id}/comparison?baseline_experiment_id=`
- [x] Comparison builder: paired scorecard diff matched on `(strategy, index_id)` in `application/jobs/service.py`

### Contracts & wiring
- [x] `.importlinter`: add `rag_sdk.prompts` to `ports-before-integrations`
- [x] Update `CLAUDE.md` (family list, prompt contract, experiments, rename, tuning)
- [x] Update existing tests/conftest imports affected by renames; run full check suite (ruff, pyright, lint-imports, pytest) green — 175 passed, 0 pyright errors, 4/4 contracts

## Task Order

```
prompt-family ──▶ prompt-migration ──▶ contracts-and-wiring
metric-reasons ──▶ (independent)
strategy-run-rename ──▶ execution-tuning ──▶ experiment-entity ──▶ contracts-and-wiring
```

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced. (Applied: internal-only `render_passages` → `_render_passages`, MongoDocument alias deduplicated, named the `messages[1:]` slice, `task_group` naming. One polish edit reverted by the applier: extracting `current_date` off the base class — the base-class helper is an explicit recorded user decision in `02-preferences.md`.)

#### Bug sweep findings and resolutions

| # | Finding | Resolution |
|---|---|---|
| 1 | Crashed experiment never persisted (`store.save` unreachable after propagating exception) | Fixed: save moved into the `finally` — a crash now persists as FAILED (spec requirement) |
| 2 | `asyncio.gather` siblings kept running after an unexpected exception settled the job FAILED (torn state, spend after failure) | Fixed: `asyncio.TaskGroup` cancels siblings on first unexpected error, matching the old sequential loop's abort semantics; happy path (semaphore FIFO) unchanged |
| 3 | Forced-answer transcript dropped tool-call arguments the old message replay preserved | Fixed: transcript renders each tool call's name + arguments JSON |
| 4 | `build_calibration(random_seed=…)` never used the parameter (calibration has no bootstrap; the design conflated it with `summarize`) | Fixed: parameter removed; the seed lives where the bootstrap actually runs (`build_scorecards`/`summarize`) |
| 5 | `Experiment.baseline_strategy=None` persisted while scorecards were computed against `strategies[0]` | Fixed: resolved at submission (`request.baseline_strategy or request.strategies[0]`), field non-optional, `_run_scored_job` reads `record.baseline_strategy` |
| 6 | One process-wide seed means concurrent retry storms jitter in lockstep | Kept: explicitly the approved design (`random_seed` seeds retry jitter for reproducibility); documented tradeoff — revisit only if provider retry synchronization is observed |
| 7 | TokenRecall reason said tokens were "present in context" but the metric intersects with the answer | Fixed: reason now says "present in the answer" (spec's template was factually wrong) |
| 8 | Experiment name uniqueness unenforced | No action: documented non-goal in `05-risks.md` (label, not key; `experiment_id` is the addressable key) |
| 9 | Zero test coverage for the experiments area | No action in this plan (module 07 scope: "keep the suite green without writing new tests"); noted as the top follow-up |
| 10 | `../rag-frontend` pipeline view still simulates the old system+user prompt pair | No action (other repo, display-only, prompt text is not a wire contract); noted for follow-up |

## Deviations from plan (applied, with reasons)

1. **`ExperimentSummary`/`StoredExperiment` live in `infrastructure/app_database/schemas.py`** (not `application/jobs/schemas.py`) and **`UnknownExperimentError` in `infrastructure/app_database/errors.py`** (not `application/jobs/errors.py`): the `ExperimentStore` port is infrastructure and the layers contract forbids infrastructure importing application models/errors. Mirrors `ExecutionSummary`/`StoredExecution`/`UnknownExecutionError` exactly.
2. **`AppDatabase` gained an `experiments` property** (+ both impls) — the spec's file list omitted the wiring `get_experiment_store()` needs.
3. **`ExecutionTuning` lives in `application/execution/tuning.py`** (not `schemas.py`): `execution/schemas.py` imports `jobs/schemas.py` for `ExecutionRecord` payloads, so importing `ExecutionTuning` back from it in `jobs/schemas.py` would be a circular import.
4. **`build_scorecards`/`summarize` also take `random_seed`**: deleting `BOOTSTRAP_SEED` requires it — `summarize()` shared the constant for scorecard confidence intervals.
5. **Semaphore guard extracted to module-level `_guarded_run`** (spec's pseudocode nested it inside `run_batch_job`): codebase-change guideline §3 forbids nested functions.
6. **Concrete `_render` hooks take `FrozenModel` and narrow via `model_validate`**: pyright strict (`reportIncompatibleMethodOverride`) rejects parameter-narrowing overrides; the plan's type note assumed they were accepted. No `# pyright: ignore` exists in the codebase, so none were introduced.
7. **`ExperimentRequest` in `application/jobs/schemas.py`** (module 06 said `api/experiments/schemas.py`): the service layer cannot take an api-layer type; mirrors `EvaluationRequest`'s placement. `api/experiments/schemas.py` holds only `ExperimentSubmission`.
8. **`call_arguments.py` untouched**: `random_seed` seeds our retry jitter, not a litellm call argument.
9. **`call_with_retries` builds one `random.Random` per call** (spec's shape): jitter stays random per attempt within a call series while the series is reproducible per seed.
