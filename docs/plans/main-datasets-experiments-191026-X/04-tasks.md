# Implementation Tasks

Each group maps to one spec in `06-implementation/`. Run `make lint` after each backend group.

## Task Breakdown

### 01 · Dataset persistence (`06-implementation/01-dataset-persistence`)
- [x] Add the dataset DTOs, limits, `LegacyEvaluationDataset` and the new `ExperimentSummary` fields to `app_database/schemas.py`
- [x] Rename `UnknownEvaluationDatasetError` → `UnknownDatasetError`; add `UnknownDatasetCaseError`
- [x] Replace `EvaluationDatasetStore` with the `DatasetStore` port in `app_database/base.py`
- [x] Add the `datasets`, `dataset_cases` and `dataset_knowledge_bases` tables; move `evaluation_datasets` to `LEGACY_METADATA`
- [x] Write `sql/datasets.py::SqlDatasetStore`
- [x] Write `sql/migrations.py::migrate_sql_app_database` (legacy datasets + experiment columns)
- [x] Write `mongo/datasets.py::MongoDatasetStore`
- [x] Write `mongo/migrations.py::migrate_mongo_app_database`
- [x] Add `legacy_datasets.py::dataset_from_legacy` (shared converter)
- [x] Wire the new stores and migrations into `SqlAppDatabase` / `MongoAppDatabase`

### 02 · Dataset files, seeding input & database copy (`06-implementation/02-dataset-files-and-copy`)
- [x] Add `infrastructure/datasets/schemas.py` (`DatasetFile`, `DatasetFileCase`)
- [x] Make `read_dataset_files` return `list[DatasetFile]`
- [x] Rewrite `evaluation_datasets/noctule_corp.json` to the `DatasetFile` format
- [x] Add `AppDataCopyCounts`; add `experiments_copied` to `DatabaseCopyStatus`
- [x] Make `copy_app_data` copy experiments; delete `seed_evaluation_datasets`
- [x] Update `DatabaseCopyTracker.finish` and `switching.py`

### 03 · Dataset application domain (`06-implementation/03-dataset-application`)
- [x] Add `application/datasets/schemas.py` (drafts, patches, assignment)
- [x] Add `application/datasets/errors.py`
- [x] Add `application/datasets/service.py`: `DatasetService`, `seed_datasets`, `select_experiment_cases`, `evaluation_case`
- [x] Add `existing_concept_paths` to `application/knowledge_bases/service.py`
- [x] Switch `composition._prepare_infrastructure` and `switching.activate_database` to `seed_datasets`

### 04 · Dataset HTTP API (`06-implementation/04-dataset-api`)
- [x] Add `api/datasets/dependencies.py` (`get_dataset_service`, `dataset_errors_to_http`)
- [x] Add `api/datasets/router.py` (11 routes)
- [x] Register `datasets_router` in `main.py`

### 05 · Experiments backend (`06-implementation/05-experiments-backend`)
- [x] Make `ExperimentRequest` standalone with `knowledge_base_id`; delete `EvaluationRequest`
- [x] Add `Experiment.knowledge_base_id` / `dataset_name`, `EvaluationCaseResult.category` and `CaseBatch.category`
- [x] Refactor `submit_experiment_job` / `plan_case_batches` to take the `Dataset`; add `load_experiment`
- [x] Add `UnreadableExperimentError`
- [x] Rewrite the experiments router with `experiment_errors_to_http`
- [x] Remove `/evaluations` (router, job code, registry, `record_evaluation`, `application/evaluation/{service,errors}.py`)
- [x] Delete `EvaluationDataset` from the SDK

### 06 · Web: Playground rename (`06-implementation/06-web-playground-rename`)
- [x] Rename the section id/label/hash to `playground`; add the `experiments` section
- [x] Rename `components/experiment/` → `components/playground/`, `ExperimentSection` → `PlaygroundSection`, `ExperimentSettings` → `PlaygroundSettings`
- [x] Rename `useExperimentRun` → `usePlaygroundRun`, `ExperimentRun` → `StrategyRun`, `ExperimentSelection` → `PlaygroundSelection`
- [x] Move `ProviderRolePickers` to `components/shared/`; update the copy that says "Experiment"

### 07 · Web: datasets (`06-implementation/07-web-datasets`)
- [x] Add `lib/datasets/schemas.ts` and the dataset functions in `lib/api.ts`
- [x] Add the `useDatasets` and `useDataset` hooks
- [x] Build `DatasetsSection`, `DatasetList`, `DatasetCreateForm`, `DatasetImportButton`, `DatasetEditor`, `DatasetCaseForm`, `KnowledgeBasePicker`
- [x] Add `KnowledgeBaseDatasets` panel to `ChunkingSection`
- [x] Add `experiments_copied` to the infrastructure types and the copy dialog text

### 08 · Web: experiments (`06-implementation/08-web-experiments`)
- [x] Add `lib/experiments/schemas.ts`, `lib/experiments/requests.ts` and the experiment functions in `lib/api.ts`
- [x] Add the `useExperiments` and `useExperiment` (polling) hooks
- [x] Extract `ScorecardTable` / `CaseVerdictTable` from `HistorySection` into `components/shared/`
- [x] Build `ExperimentsSection`, `ExperimentList`, `ExperimentForm`, `ExperimentDetail`, `ExperimentComparisonView`
- [x] Wire the `experiments` section and its side note in `App.tsx`

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.

## Task Order

```mermaid
flowchart TD
    T01[01 persistence] --> T02[02 files & copy]
    T01 --> T03[03 application]
    T02 --> T03
    T03 --> T04[04 dataset API]
    T03 --> T05[05 experiments backend]
    T06[06 playground rename] --> T07[07 web datasets]
    T06 --> T08[08 web experiments]
    T04 --> T07
    T05 --> T08
    T07 --> T08
    T04 --> QG[Quality gate]
    T05 --> QG
    T08 --> QG
```

You can do group 06 at any time. It touches only `apps/web`.

## Execution Notes (2026-10-19)

All groups are implemented. Checks: ruff, ruff format, pyright, lint-imports, 182 pytest tests, web `tsc` (with `--types react,react-dom`) and `make build-web` pass. The Mongo 8 and Postgres 17 adapters and migrations were smoke-tested on throwaway containers. The UI was checked in a browser against an isolated server.

Deviations from the plan:
- **Tests migrated (outside the plan):** `test_api_e2e.py` (evaluation e2e → experiments), `test_infrastructure.py` (insert-only seed, `AppDataCopyCounts`, experiments copy), `test_evaluation_service.py`, `test_tracing_e2e.py`, `conftest.py` (`get_experiment_store` override). New `test_datasets.py`.
- **`existing_concept_paths`** drops paths that resolve outside the knowledge base folder (path traversal guard).
- **`assign_knowledge_bases`** validates only newly added KB ids, so a KB that left the disk can stay assigned or be unassigned.
- **Narrow store writes:** `DatasetStore.update_details` and `DatasetStore.assign_knowledge_bases` replace the whole-dataset `save` for rename and assignment, so concurrent case edits are not overwritten.
- **Experiment list** merges running experiments from the registry with the store, so a running experiment is listed before it finishes.
- **Legacy migrations** keep the `evaluation_datasets` table/collection when a row cannot be read (warning `legacy_evaluation_datasets_kept`) instead of dropping it.
- **Removed orphans:** `summarize_evaluation`, `EvaluationJob` in `JobRegistry`.
- **Web:** `formatPercent` moved to `lib/format.ts`; new `components/shared/ConfirmButton.tsx` for the two-click delete; `CaseVerdictTable` has one column per (architecture, index) and takes `indexIds`; `KnowledgeBasePicker` takes `string[] | null` (null = list not loaded); `useExperiment` keeps polling after a failed poll; the KB datasets panel refreshes when the Knowledge bases view becomes visible (`isVisible`); `experimentRuns` renamed `playgroundRuns`; single-run copy that said "Experiment" now says "Playground".
- **Biome (skill Phase 4):** the repo has no Biome config and no `pnpm check` script, so that step does not apply. `make lint` and `make build-web` are the project gates.

Known low-risk gaps (not fixed):
- An upgraded install keeps the migrated `noctule_corp` with name `noctule_corp` and an empty description; the insert-only seed does not update it.
- A case update that races a delete of the same case recreates it.
