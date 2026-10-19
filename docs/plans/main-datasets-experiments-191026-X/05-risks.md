# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The boot migration drops `evaluation_datasets` before the new rows are safe | high | SQL: copy and drop in one `engine.begin()` transaction, so a failure rolls back both. Mongo: `$setOnInsert` upserts first, `drop()` last, so a re-run after a crash is safe. Back up `data/rag.sqlite3` (and the Postgres/Mongo databases) before the first boot. |
| SQLite ignores `ON DELETE CASCADE` (foreign keys are off) | med | Never rely on the cascade. The adapter deletes `dataset_cases` and `dataset_knowledge_bases` explicitly, in the same transaction, before the `datasets` row. |
| `ALTER TABLE experiments ADD COLUMN` on an old database | low | The migration adds a column only when `inspect(...).get_columns` does not list it. Both columns are nullable TEXT. SQLite ≥ 3.24 and Postgres ≥ 10 (the catalog minimums) support it. |
| Old experiment payloads (`knowledge_base_ids` list) no longer validate | low | `GET /experiments/{id}` returns 410 (`UnreadableExperimentError`), which matches history. The list endpoint still works, because the new summary fields are nullable. The web never used the experiments API, so few or no such rows exist. |
| Two users edit the same dataset at once | low | The last write wins at case level. `save_case` / `delete_case` touch one case, so concurrent edits to different cases do not overwrite each other. Whole-dataset `save` is used only for create, import, seed, copy, rename and assignment. |
| A Mongo document grows past 16 MB | low | `MAXIMUM_DATASET_CASES = 1000` caps a dataset at well under 16 MB for normal text cases. |
| `SqlDatasetStore._iter_all` reads one dataset per query (N+1) | low | Only `copy_app_data` uses it, and datasets are few. This is a deliberate simplification. Revisit if copies of more than about 1k datasets get slow. |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Existing tests reference removed code (`/evaluations`, `select_cases`, `EvaluationDataset`, `seed_evaluation_datasets`, `UnknownEvaluationDatasetError`) | high | `make check` fails until these tests are migrated: `test_api_e2e.py` (evaluation e2e and `write_demo_dataset`), `test_evaluation_service.py`, `test_infrastructure.py` (seed/copy), and the SDK tests that import `EvaluationDataset`. Test work is outside this plan, but schedule it right after group 05. |
| The web rename (`experiment` → `playground`, `ExperimentRun` → `StrategyRun`) misses a reference | med | After the rename, run `grep -rn "ExperimentRun\|useExperimentRun\|ExperimentSection\|ExperimentSettings\|components/experiment\|'experiment'" apps/web/src`. The result must be empty, and `make build-web` must pass. |
| A bookmarked `#` URL or keyboard shortcut points to the old section | low | Playground keeps hash `''` and shortcut `1`. Experiments gets `#experiments` and shortcut `8`. Existing hashes do not change. |
| `datasets_copied` / `experiments_copied` web types drift from the backend | low | Update `WEB/lib/infrastructure/schemas.ts::DatabaseCopyStatus` in the same change (group 07). |
| History still shows legacy "Dataset evaluation" records, but nothing writes new ones | low | Intended. `EvaluationJob` stays only for reading. |

## Edge Cases Identified

- **The dataset is assigned to no KB.** The dataset is valid, but `POST /experiments` returns 409 `DatasetNotAssignedError`. The experiment form lists only the datasets assigned to the selected KB.
- **A KB folder is removed after assignment.** Assignments stay (KB ids are strings). The experiment then fails with the existing 404 `UnknownKnowledgeBaseError`. Assigning a KB that is not on disk returns 422.
- **A dataset has zero cases, or `case_ids` selects none.** 409 `EmptyDatasetSelectionError`. The UI disables "Run" for datasets with `case_count == 0`.
- **Unknown `case_ids`.** 400 `UnknownExperimentCasesError` (this keeps today's behavior).
- **None of a case's expected source paths exist in the experiment KB.** The paths are filtered to an empty tuple, so the source metrics read `None` for that case.
- **Duplicate `case_id` in a draft, import file or seed file.** The pydantic validator rejects it with 422. For seed files, `read_dataset_files` logs `dataset_file_skipped`.
- **A seed file has no `dataset_id`.** It is skipped with `dataset_seed_file_skipped` (reason `missing_dataset_id`).
- **The seed id is already stored.** Nothing happens (insert-only), so user edits stay.
- **The case limit is reached.** `add_case` raises `DatasetCaseLimitError` (409). Import and draft creation fail validation at `max_length` (422).
- **A dataset is deleted while an experiment runs.** The run continues: `Experiment.cases` already holds copies.
- **A dataset is deleted after experiments used it.** The experiment detail shows `dataset_name` with "(deleted)".
- **`DatasetCasePatch` with `"category": null`.** The category is cleared, because the service uses `exclude_unset`. An omitted field stays unchanged.
- **A database switch with `copy_database_data=true`.** Datasets (cases + assignments), history and experiments are copied. Then `seed_datasets` inserts only the missing seed ids.
