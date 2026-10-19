# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado (6 parallel Explore tasks: structure, datasets/experiments code, persistence, config/infrastructure, data structures/API, patterns)
- **Participation Level**: Equilibrado (17 questions asked)
- **Detail Level**: Detailed (specs carry near-final code; follow it unless it is flawed)

## 💬 Q&A and Rationale

### 🏷️ Scope

**Q:** What is the scope of this plan?
**A:** Backend + web datasets + experiments UI.
**Decision:** Server dataset module and API, the web Datasets page, the KB datasets panel, and a new web Experiments page (create, progress, results, compare).
**Rejected:** Backend-only and datasets-only, because the experiments API has no UI today and the user wants to compare methods.

**Q:** How do we name the web sections, given that the current "Experiments" section runs one question?
**A:** Rename it to Playground.
**Decision:** Section id `experiment` becomes `playground` (label "Playground"). A new section `experiments` (label "Experiments") holds dataset experiments. Web internals are renamed to match: `ExperimentRun` becomes `StrategyRun`, `useExperimentRun` becomes `usePlaygroundRun`, and `components/experiment/` becomes `components/playground/`.
**Rejected:** A new "Evaluations" section, because it keeps the wrong meaning of "experiment".

### 🏷️ Domain model

**Q:** How do datasets relate to knowledge bases?
**A:** Many-to-many.
**Decision:** `Dataset.knowledge_base_ids: tuple[str, ...]` (sorted, unique), stored in the `dataset_knowledge_bases` join table (SQL) or an array field (Mongo). An empty tuple is allowed: the dataset is not assigned yet.
**Rejected:** One KB per dataset.

**Q:** Where does the dataset domain model live?
**A:** Server domain + SDK input.
**Decision:** `Dataset`, `DatasetCase` and `DatasetSummary` live in `rag_server/infrastructure/app_database/schemas.py`, because the store returns them and infrastructure cannot import application. `rag_sdk.evaluation.schemas.EvaluationCase` stays the evaluation input. The server converts each case with `evaluation_case(dataset_case)`. `rag_sdk.evaluation.schemas.EvaluationDataset` has no other user, so it is removed.
**Rejected:** Extending the SDK model, because it puts server metadata in the framework-free SDK.

**Q:** Which fields does a case have?
**A:** Current fields + category.
**Decision:** `case_id`, `question`, `expected_answer`, `category: str | None`, `expected_source_paths: tuple[str, ...]`. The category does not reach the SDK. `EvaluationCaseResult.category` carries it into experiment results for grouping.
**Rejected:** Current fields only.

**Q:** With many-to-many, expected_source_paths can be wrong in another KB. How do we handle them?
**A:** Keep them; the metric is not measured.
**Decision:** When an experiment selects its cases, `select_experiment_cases` keeps only the expected source paths that exist as files under `knowledge_bases_directory / knowledge_base_id`. If none remain, the SDK source metrics return `MetricReading()` (value `None`), so the scorecard skips them for that case.
**Rejected:** Paths per (case, KB) assignment, because it is too complex. Dropping the paths, because it breaks the retrieval metrics.

### 🏷️ Persistence

**Q:** How do we store datasets in SQL?
**A:** Normalized tables.
**Decision:** The tables are `datasets`, `dataset_cases` (PK `dataset_id, case_id`, with a `position` column for order) and `dataset_knowledge_bases` (PK `dataset_id, knowledge_base_id`). Mongo uses one `datasets` document per dataset with embedded `cases` and a `knowledge_base_ids` array.
**Rejected:** Summary columns + one JSON payload, because each case edit rewrites the full payload.

**Q:** What do we do with the legacy evaluation_datasets table?
**A:** One-time boot migration.
**Decision:** On app-database construction, copy the legacy rows/documents into the new layout (`source="seed"`, `name=dataset_id`, `knowledge_base_ids=(knowledge_base_id,)`), then drop the legacy table or collection. SQL does this in one transaction. Mongo uses `$setOnInsert` upserts and then drops the collection, so a re-run after a crash is safe.
**Rejected:** Ignoring legacy data.

**Q:** What is the new seed behavior?
**A:** Insert only if missing.
**Decision:** `seed_datasets` creates a dataset only when `store.contains(dataset_id)` is false. After that, the user owns it.
**Rejected:** Read-only seeded datasets.

**Q:** Do we copy experiments on a database switch?
**A:** Yes.
**Decision:** `copy_app_data` returns `AppDataCopyCounts(executions, datasets, experiments)`. `DatabaseCopyStatus` gets `experiments_copied`.
**Rejected:** Leaving experiments behind.

### 🏷️ API & behavior

**Q:** How do users edit datasets and cases?
**A:** Dataset + case CRUD.
**Decision:** Endpoints for dataset create/patch/delete, KB assignment, and case add/patch/delete one at a time. Store-level `save_case` / `delete_case` touch one case.
**Rejected:** Whole-dataset replace only.

**Q:** Which import/export formats?
**A:** JSON import + export.
**Decision:** `DatasetFile` is the one JSON format: seed files, import body and export response. The seed file `evaluation_datasets/noctule_corp.json` is rewritten to this format.
**Rejected:** CSV, and no import/export.

**Q:** What happens when a user deletes a dataset that experiments used?
**A:** Allow the delete.
**Decision:** Experiments keep `dataset_id`, `dataset_name` and a copy of their cases, so the results stay valid. The web shows "(deleted)" when the dataset id is not in the dataset list.
**Rejected:** Block with 409, and archive.

**Q:** Where does the user assign datasets to knowledge bases?
**A:** Both pages.
**Decision:** There is one assignment endpoint, `PUT /datasets/{dataset_id}/knowledge-bases`. The dataset editor and the KB datasets panel both call it. The KB panel reads `GET /datasets` and toggles one dataset at a time.
**Rejected:** The dataset page only.

### 🏷️ Experiments

**Q:** What is the new experiment shape?
**A:** 1 KB + 1 dataset + N strategies.
**Decision:**
- `ExperimentRequest.knowledge_base_id: str` replaces `knowledge_base_ids`.
- If the dataset is not assigned to that KB, the API returns 409 (`DatasetNotAssignedError`).
- `Experiment.knowledge_base_id: str` and `Experiment.dataset_name: str` are new.
- `ExperimentSummary` gets the nullable `knowledge_base_id` and `dataset_name`.
- A legacy experiment payload that no longer validates returns 410 (`UnreadableExperimentError`), the same as history's `UnreadableExecutionRecordError`.

**Rejected:** N KBs + 1 dataset.

**Q:** What do we do with /evaluations?
**A:** Remove it.
**Decision:** Delete `api/evaluations/`, `submit_evaluation_job`, `run_evaluation_job`, `_run_and_record_evaluation_job`, `record_evaluation`, `get_evaluation_registry`, `app.state.evaluations` and `EvaluationRequest`. Also delete `application/evaluation/service.py` and `application/evaluation/errors.py`. Keep `EvaluationJob` and `ExecutionKind "evaluation"`, so legacy history records still render.
**Rejected:** Keeping it.

**Q:** Which experiments UI?
**A:** Create, progress, results, compare.
**Decision:** The page has 4 views: list, form, detail (polls while running), and compare (uses `GET /experiments/{id}/comparison`).

### 🏷️ Agent decisions (not asked)

- **Ids:** Dataset ids and generated case ids are `uuid4().hex`. Seed and import files can carry `case_id`s, and the code keeps them (they must be unique). A seed file's `dataset_id` is kept. An import always gets a new `dataset_id`.
- **No admin guard:** Dataset mutations have no `require_admin_token`. They match KB ingestion and index builds, which are not guarded.
- **Limits:** `MAXIMUM_DATASET_CASES = 1000`, `MAXIMUM_DATASET_NAME_LENGTH = 120`, `MAXIMUM_DATASET_DESCRIPTION_LENGTH = 2000`, `MAXIMUM_CATEGORY_LENGTH = 80`, `MAXIMUM_CASE_ID_LENGTH = 64`, `MAXIMUM_DATASET_PAGE_SIZE = 200`.
- **Unknown KB in a request body:** The response is 422, not 404, because the resource in the path exists.
- **Empty datasets:** They are allowed. An experiment over a selection with zero cases returns 409 (`EmptyDatasetSelectionError`).
- **Sync stores, sync dataset routes:** This is the existing convention. FastAPI's threadpool runs the blocking store calls.
