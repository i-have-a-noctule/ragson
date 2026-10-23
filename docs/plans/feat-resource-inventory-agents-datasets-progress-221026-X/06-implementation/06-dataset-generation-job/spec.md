# Dataset-Generation Job + Persistence Implementation

## Overview

A background job that resolves the model, loads the knowledge base, runs the generation agent, reports progress and saves a `generated` dataset with its summary. This module also covers the `source='generated'` and `generation` column migration and the tool-support check.

## Files to Modify/Create

- `apps/server/src/rag_server/infrastructure/app_database/schemas.py`:
  - `DatasetSource` + `"generated"`;
  - `QueryType`, `QueryTypeQuota`, `TestPlan`, `DatasetGenerationSummary`;
  - `Dataset.generation: DatasetGenerationSummary | None = None`. `DatasetSummary` gets `source` (if missing) for the list badges.
- `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py:35-46`: CHECK becomes `source IN ('user', 'seed', 'generated')`; add `Column("generation", Text, nullable=True)`.
- `apps/server/src/rag_server/infrastructure/app_database/sql/datasets.py`: write and read `generation` as JSON (`DatasetGenerationSummary.model_dump_json()` / `model_validate_json`).
- `apps/server/src/rag_server/infrastructure/app_database/sql/migrations.py`: `_allow_generated_dataset_source(connection)` + `_add_dataset_generation_column(connection)`, called from `migrate_sql_app_database`.
- `apps/server/src/rag_server/infrastructure/app_database/mongo/datasets.py`: persist and read the `generation` field. No migration is needed.
- `apps/server/src/rag_server/application/datasets/service.py`: `GENERATED_SOURCE = "generated"` (next to :37-38); `create_generated(knowledge_base_id, name, description, cases, generation) -> Dataset`.
- `apps/server/src/rag_server/application/providers/model_listing.py`: `tool_calling_support(provider_type, model) -> bool | None` (spec in module 04).
- `apps/server/src/rag_server/application/dataset_generation/{__init__,schemas,errors,service}.py` (new).
- `apps/server/src/rag_server/application/jobs/registry.py:13,50`: add `DatasetGeneration` to the TypeVar bound and a `_tracked_job_id` branch returning `generation_id`.
- `apps/server/src/rag_server/api/datasets/schemas.py`: `DatasetGenerationSubmission(generation_id, status, status_url)` and `DATASET_GENERATION_STATUS_URL_TEMPLATE = "/datasets/generations/{generation_id}"`.
- `apps/server/src/rag_server/api/datasets/router.py`: `POST /generations` (202) and `GET /generations/{generation_id}`. Declare them before any `/{dataset_id}` route that could shadow them.
- `apps/server/src/rag_server/api/datasets/dependencies.py`: `get_dataset_generation_service`; error tuples extended (`UnknownDatasetGenerationError` → 404, `ModelCannotCallToolsError` → 422, provider/connection errors → 503).
- `apps/server/src/rag_server/composition.py`: `app.state.dataset_generations = JobRegistry[DatasetGeneration]()` in `lifespan` (:540-551) and `get_dataset_generations_registry` (:427-448 pattern).

## Implementation Guidelines

Service (orientative):

```python
class DatasetGenerationService:
    def __init__(self, *, registry: JobRegistry[DatasetGeneration], resolver: ProviderSelectionResolver,
                 factory: ProviderFactory, connections: ConnectionService, datasets: DatasetService,
                 loader: KnowledgeBaseLoader, settings: Settings, tracing: TracingRuntime) -> None: ...

    def start(self, request: DatasetGenerationRequest) -> DatasetGeneration:
        ensure_knowledge_base_exists(request.knowledge_base_id, self._settings)
        if request.case_count > self._settings.dataset_generation_max_cases:
            raise DatasetGenerationTooLargeError(...)
        key = self._resolver.resolve_language_model(request.language_model)
        provider_type = self._connections.get(key.connection_id).provider_type
        if tool_calling_support(provider_type, key.model) is False:
            raise ModelCannotCallToolsError(model=key.model)
        language_model = self._factory.language_model(key)
        generation = DatasetGeneration(generation_id=new_id(), knowledge_base_id=..., case_count=...,
                                       language_model=ProviderSelection(connection_id=key.connection_id, model=key.model),
                                       started_at=now())
        self._registry.track(generation, self._run(generation, request, language_model))
        logger.info("dataset_generation_started", generation_id=..., knowledge_base_id=..., model=key.model)
        return generation

    async def _run(self, generation, request, language_model) -> None:
        try:
            generation.status = JobStatus.RUNNING
            bundle = await asyncio.to_thread(load_knowledge_base_bundle, request.knowledge_base_id, self._loader, self._settings)
            output = await generate_dataset(
                GenerationInput(bundle=bundle, case_count=request.case_count, random_seed=self._settings.execution_random_seed),
                language_model=language_model, settings=self._settings,
                progress=lambda update: _record_progress(generation, update),
            )
            generation.plan = output.plan
            generation.progress = ProgressUpdate(step=GENERATION_STEP_SAVING, done=0, total=1)
            dataset = await asyncio.to_thread(self._datasets.create_generated, ...)
            generation.dataset_id = dataset.dataset_id
            generation.cases_kept, generation.cases_dropped, generation.usage = len(output.cases), output.cases_dropped, output.usage
            generation.status = JobStatus.COMPLETED
        except ProviderAuthenticationError as error:  # surfaced, never swallowed
            _fail(generation, error); raise
        except (DatasetGenerationError, LanguageModelRequestError, UsageLimitExceeded, ...) as error:  # explicit list
            _fail(generation, error)
        finally:
            _fail_if_unfinished(generation); generation.finished_at = now()
```

- **Tracing:** wrap `_run`'s body in `self._tracing.root_observation(RootObservationRequest(name=f"dataset_generation.{kb_id}", tags=("dataset_generation", kb_id)))`, as `IngestionPipeline.ingest` does.
- **Exceptions:** no `except Exception`. List the error types; Pydantic AI's `UnexpectedModelBehavior` / `UsageLimitExceeded` are vendor errors, so translate them in `agents/dataset_generation/pipeline.py` into `DatasetGenerationError` subclasses. That keeps application free of `pydantic_ai` imports.
- **Dataset name default:** `f"{knowledge base title or id} · generated {YYYY-MM-DD}"`. Description: `plan.summary`.

SQL migration:

- **Postgres:** read `inspect(connection).get_check_constraints("datasets")`. If `datasets_source_check` lacks `generated`, run `ALTER TABLE datasets DROP CONSTRAINT datasets_source_check` then `ALTER TABLE datasets ADD CONSTRAINT datasets_source_check CHECK (source IN ('user','seed','generated'))`.
- **SQLite:** read `SELECT sql FROM sqlite_master WHERE name='datasets'`. If it contains `'generated'`, skip. Otherwise, on a raw DBAPI connection **outside** `engine.begin()`, run `PRAGMA foreign_keys=OFF`, then in a transaction:
  1. create `datasets_new` from the current `tables.datasets` DDL (with the new CHECK and the `generation` column);
  2. `INSERT INTO datasets_new (<old columns>) SELECT <old columns> FROM datasets`;
  3. `DROP TABLE datasets`;
  4. `ALTER TABLE datasets_new RENAME TO datasets`;
  5. `PRAGMA foreign_key_check`, failing on any row.

  After commit, run `PRAGMA foreign_keys=ON`. `migrate_sql_app_database` therefore needs a pre-transaction SQLite step; split it as `_rebuild_sqlite_datasets_if_needed(engine)` before the existing `engine.begin()` block.
- **`generation` column on Postgres / already-rebuilt tables:** `ALTER TABLE datasets ADD COLUMN generation TEXT` when it's missing (same as `_add_missing_experiment_columns`).
- **Logging:** `logger.info("dataset_source_constraint_migrated", dialect=...)`.

## Dependencies

- Module 05 (`generate_dataset`).
- Module 03 (settings).
- Existing `ProviderSelectionResolver`, `ProviderFactory`, `load_knowledge_base_bundle`, `DatasetService`, `JobRegistry`.

## Integration Notes

- **Wire models** consumed by module 08 after `pnpm generate:api`: `DatasetGenerationRequest`, `DatasetGenerationSubmission`, `DatasetGeneration`, `Dataset.generation`, `Dataset.source`.
- **Progress steps:** `reading`, `planning`, `writing` (done = kept, total = target) and `saving`.
- **Tests** (`apps/server/tests/test_dataset_generation.py`):
  - The happy path with `build_harness` + a scripted fake model: POST 202, poll until completed, the dataset exists with `source == "generated"`, `knowledge_base_ids == [kb]`, categories are query types and `generation.plan` is present.
  - A tool-less model gives 422.
  - An unknown KB gives 404.
  - An auth error gives a failed job with the message.
  - **Migration:** create a SQLite file with the old DDL + a dataset row with cases; boot `SqlAppDatabase`; rows, cases and assignments are intact; inserting `source='generated'` works; the second boot is a no-op.
