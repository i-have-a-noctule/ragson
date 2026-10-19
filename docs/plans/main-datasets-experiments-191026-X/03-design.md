# Technical Design

Paths: `SDK = packages/rag-sdk/src/rag_sdk`, `SRV = apps/server/src/rag_server`, `WEB = apps/web/src`.

## Architecture Decisions

1. **Persistence DTOs live in `SRV/infrastructure/app_database/schemas.py`.** The store returns `Dataset`, `DatasetCase` and `DatasetSummary`. Infrastructure cannot import application (`server-layers` contract). Application request DTOs (`DatasetDraft`, `DatasetPatch`, …) live in `SRV/application/datasets/schemas.py`.
2. **`EvaluationDatasetStore` is replaced by `DatasetStore`.** `AppDatabase.datasets` keeps its name and returns `DatasetStore`. Only the port and its two adapters change, so every `app_database.datasets` caller keeps working.
3. **SQL is normalized and has no ON DELETE CASCADE.** SQLite runs without `PRAGMA foreign_keys=ON`, so the adapter explicitly deletes the child rows (`dataset_cases`, `dataset_knowledge_bases`) in the same transaction before the `datasets` row. `ForeignKey` stays declared, so Postgres enforces integrity.
4. **The boot migrations run inside the `AppDatabase` constructors.** `SqlAppDatabase.__init__` calls `create_all` and then `migrate_sql_app_database(engine)`. `MongoAppDatabase.__init__` calls `migrate_mongo_app_database(database)`. Vendor errors map to `AppDatabaseOperationError(operation="connect")`, as `create_all` errors do today.
5. **The file format is `DatasetFile` in `SRV/infrastructure/datasets/schemas.py`.** One format serves seed files, the import body and the export response.
6. **`DatasetService` is a class with a keyword-only constructor:** `DatasetService(*, store: DatasetStore, knowledge_bases_directory: Path)`. The API builds it per request in `SRV/api/datasets/dependencies.py::get_dataset_service`. It uses `Depends(get_app_database)`, so test overrides of `get_app_database` reach it. This avoids the `get_experiment_store` override caveat.
7. **Experiment orchestration leaves the router.** `submit_experiment_job` now takes the `Dataset`. It calls `select_experiment_cases(...)`, which checks the assignment, case ids, empty selection and source paths. The router only resolves dependencies, calls the service, and maps errors through `experiment_errors_to_http()`.
8. **Legacy experiment payloads are not migrated.** `load_experiment(store, experiment_id)` raises `UnreadableExperimentError` when a payload fails validation, and the router maps it to 410. Summaries still list them, because the new summary fields are nullable.
9. **The `/evaluations` path is removed.** History keeps `EvaluationJob` and kind `"evaluation"` so it can read legacy records. The code that writes them is gone.
10. **Web: types are plain TS interfaces.** There is no zod, which matches `WEB/lib/schemas.ts`. One `lib/<domain>/schemas.ts` per domain. API functions go in `WEB/lib/api.ts`.

## Patterns & Conventions

| Need | Mirror this |
|---|---|
| Store port with `@final` wrappers + `_` hooks + vendor error wrapping | `SRV/infrastructure/app_database/base.py::ExperimentStore` |
| SQL adapter (upsert, `engine.begin()`, summary rows) | `SRV/infrastructure/app_database/sql/experiments.py` |
| Mongo adapter (`_id` = domain id, `replace_one(upsert=True)`, `create_index`) | `SRV/infrastructure/app_database/mongo/experiments.py` |
| One-time legacy migration in one transaction | `SRV/infrastructure/connections/legacy_migration.py::migrate_legacy_connection_tables` |
| "Unknown X" error = domain root + `KeyError` + `@override __str__` | `SRV/infrastructure/app_database/errors.py::UnknownExperimentError` |
| Error → HTTP mapping via a context manager with error tuples | `SRV/api/infrastructure/dependencies.py::infrastructure_errors_to_http` |
| CRUD routes (201 create, 204 delete returning `Response`) | `SRV/api/providers/router.py` |
| Unreadable persisted payload → 410 | `SRV/application/execution/errors.py::UnreadableExecutionRecordError` and `SRV/api/history/router.py` |
| Structured logs | `logger = get_logger(__name__)`; `logger.info("dataset_created", dataset_id=..., case_count=...)` |
| Timestamps | `datetime.now(UTC)`; SQL stores ISO text through `model_dump(mode="json")`. |
| Web data hook with refresh | `WEB/hooks/useIndexCatalog.ts` |
| Web checkbox list | `WEB/components/shared/OptionCheckbox.tsx` |
| Web request validation → `{ ok: true, … } \| { ok: false, message }` | `WEB/lib/run/requests.ts::readBatchRequest` |

Code rules that apply to every module:
- No comments.
- Spelled-out names (`knowledge_base_id`, never `kb_id`).
- No `cast`, no `getattr`, no `except Exception`, no `dict[str, object]` bags across layers.
- Keyword-only constructors.
- Domain errors only in `errors.py`.
- Schemas only in `schemas.py`.

## Dependencies

There are no new dependencies. The code uses the installed versions only:
- `sqlalchemy>=2.1.5` (Core, `inspect`, `func`, `delete`, `update`)
- `pymongo>=4.19.0` (`$setOnInsert`, positional `$`, `$pull`, `$size` in find projection; MongoDB ≥ 4.4 is already the catalog minimum)
- `pydantic` (v2)
- `fastapi`
- web: React 19 and `lucide-react`

## Integration Points

| Where | What changes |
|---|---|
| `SRV/infrastructure/app_database/base.py` | `EvaluationDatasetStore` → `DatasetStore`; `AppDatabase.datasets -> DatasetStore`. |
| `SRV/infrastructure/app_database/sql/app_database.py::SqlAppDatabase.__init__` | `SqlDatasetStore(engine=engine)`; `migrate_sql_app_database(engine)` after `METADATA.create_all(engine)`. |
| `SRV/infrastructure/app_database/mongo/app_database.py::MongoAppDatabase.__init__` | `MongoDatasetStore(collection=database[DATASETS_COLLECTION])`; `migrate_mongo_app_database(database)`. |
| `SRV/application/infrastructure/app_data.py` | `seed_evaluation_datasets` is deleted (it moves to `application/datasets/service.py::seed_datasets`); `copy_app_data` returns `AppDataCopyCounts` and copies experiments. |
| `SRV/application/infrastructure/switching.py::activate_database`, `::_copy_previous_database` | Calls `seed_datasets`; passes `AppDataCopyCounts` to `tracker.finish`. |
| `SRV/application/infrastructure/registry.py::DatabaseCopyTracker.finish` | Signature `finish(self, counts: AppDataCopyCounts)`. |
| `SRV/composition.py::_prepare_infrastructure` | Calls `seed_datasets`; deletes `get_evaluation_registry` and `app.state.evaluations`. |
| `SRV/main.py::create_app` | Removes `evaluation_router`; adds `datasets_router`. |
| `SRV/api/experiments/router.py::submit_experiment` | Uses `DatasetService` + `submit_experiment_job(...)`; `_experiment_or_http` uses `load_experiment`. |
| `SRV/application/jobs/{schemas,service}.py` | `ExperimentRequest` stands alone; `Experiment.knowledge_base_id`, `dataset_name`; `EvaluationCaseResult.category`; `CaseBatch.category`; the evaluation-job code is removed. |
| `SRV/application/execution/execution_history.py` | Deletes `record_evaluation` (it becomes an orphan). |
| `SRV/application/knowledge_bases/service.py` | New `existing_concept_paths(knowledge_base_root: Path, concept_paths: Sequence[str]) -> tuple[str, ...]`. |
| `SDK/evaluation/schemas.py` | Deletes `EvaluationDataset`. |
| `evaluation_datasets/noctule_corp.json` | Rewritten to the `DatasetFile` format. |
| `WEB/components/App.tsx` | Playground rename; new `experiments` section; `DatasetsSection` gets props. |
| `WEB/components/chunking/ChunkingSection.tsx` | Renders `<KnowledgeBaseDatasets>` after the index groups block. |
| `WEB/components/history/HistorySection.tsx` | `EvaluationDetail` uses the extracted `ScorecardTable` / `CaseVerdictTable`. |
| `WEB/components/infrastructure/DatabaseSwitchDialog.tsx`, `InfrastructureKindBlock.tsx`, `WEB/lib/infrastructure/schemas.ts` | `experiments_copied`. |

## Data Structures

### `SRV/infrastructure/app_database/schemas.py` (additions)

```python
MAXIMUM_DATASET_CASES = 1000
MAXIMUM_DATASET_NAME_LENGTH = 120
MAXIMUM_DATASET_DESCRIPTION_LENGTH = 2000
MAXIMUM_CATEGORY_LENGTH = 80
MAXIMUM_CASE_ID_LENGTH = 64
MAXIMUM_DATASET_PAGE_SIZE = 200

DatasetSource = Literal["user", "seed"]

class DatasetCase(FrozenModel):
    case_id: str = Field(min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()

class Dataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...] = ()          # normalized: sorted, unique
    cases: tuple[DatasetCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)
    created_at: datetime
    updated_at: datetime

class DatasetSummary(FrozenModel):
    dataset_id: str
    name: str
    description: str
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...]
    case_count: int = Field(ge=0)
    created_at: datetime
    updated_at: datetime

class DatasetSummaryQuery(FrozenModel):
    knowledge_base_id: str | None = None
    limit: int = Field(default=MAXIMUM_DATASET_PAGE_SIZE, gt=0, le=MAXIMUM_DATASET_PAGE_SIZE)

class LegacyEvaluationDataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    cases: tuple[DatasetCase, ...]

class ExperimentSummary(FrozenModel):          # two new nullable fields
    experiment_id: str
    name: str
    dataset_id: str
    dataset_name: str | None = None
    knowledge_base_id: str | None = None
    strategies: tuple[StrategyName, ...]
    status: ExperimentStatus
    created_at: datetime
    finished_at: datetime | None = None
```

### `SRV/infrastructure/datasets/schemas.py` (new)

```python
class DatasetFileCase(FrozenModel):
    case_id: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()

class DatasetFile(FrozenModel):
    dataset_id: str | None = Field(default=None, min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetFileCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)
```

### `SRV/application/datasets/schemas.py` (new)

```python
class DatasetCaseDraft(FrozenModel):
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()

class DatasetCasePatch(FrozenModel):         # unset field = unchanged; explicit null clears category
    question: str | None = Field(default=None, min_length=1)
    expected_answer: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] | None = None

class DatasetDraft(FrozenModel):
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetCaseDraft, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)

class DatasetPatch(FrozenModel):
    name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str | None = Field(default=None, max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)

class KnowledgeBaseAssignment(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
```

### `SRV/application/infrastructure/schemas.py` (additions)

```python
class AppDataCopyCounts(FrozenModel):
    executions_copied: int = 0
    datasets_copied: int = 0
    experiments_copied: int = 0

class DatabaseCopyStatus(FrozenModel):   # + experiments_copied: int = 0
```

### `SRV/application/jobs/schemas.py` (changes)

```python
class ExperimentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=EXPERIMENT_NAME_MAXIMUM_LENGTH)   # 120
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    strategies: list[StrategyName] = Field(min_length=1)
    index_ids: list[str] = Field(default=[DEFAULT_INDEX_ID], min_length=1)
    providers: ProviderSelections = Field(default_factory=ProviderSelections)
    parameters: StrategyParameterSet = Field(default_factory=StrategyParameterSet)
    baseline_strategy: StrategyName | None = None
    case_ids: list[str] | None = Field(default=None, min_length=1)
    # baseline_is_compared validator moves here unchanged

class EvaluationCaseResult(BaseModel):
    case: EvaluationCase
    category: str | None = None
    runs: list[StrategyRun]

class Experiment(BaseModel):
    # knowledge_base_ids: list[str]  → removed
    knowledge_base_id: str
    dataset_name: str
    # every other field unchanged

@dataclass(frozen=True)
class CaseBatch:
    case: EvaluationCase
    category: str | None
    batch_job: BatchJob
    batch_request: BatchRequest
```

`EvaluationRequest` is deleted. `EvaluationJob` stays (history reads legacy records).

### SQL tables (`SRV/infrastructure/app_database/sql/tables.py`)

| Table | Columns | Keys / indexes |
|---|---|---|
| `datasets` | `dataset_id TEXT`, `name TEXT NOT NULL`, `description TEXT NOT NULL`, `source TEXT NOT NULL`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL` | PK `dataset_id`; `CHECK source IN ('user','seed')`; index `datasets_by_name(name)` |
| `dataset_cases` | `dataset_id TEXT FK→datasets`, `case_id TEXT`, `position INTEGER NOT NULL`, `question TEXT NOT NULL`, `expected_answer TEXT NOT NULL`, `category TEXT NULL`, `expected_source_paths TEXT NOT NULL` (JSON list) | PK `(dataset_id, case_id)` |
| `dataset_knowledge_bases` | `dataset_id TEXT FK→datasets`, `knowledge_base_id TEXT` | PK `(dataset_id, knowledge_base_id)`; index `dataset_knowledge_bases_by_knowledge_base(knowledge_base_id)` |
| `experiments` | + `dataset_name TEXT NULL`, + `knowledge_base_id TEXT NULL` | added by `ALTER TABLE` when missing |
| `evaluation_datasets` | legacy; declared on `LEGACY_METADATA` only | dropped by the migration |

### Mongo `datasets` document

```json
{"_id": "<dataset_id>", "name": "...", "description": "", "source": "user",
 "knowledge_base_ids": ["noctule_corp"],
 "cases": [{"case_id": "...", "question": "...", "expected_answer": "...", "category": null, "expected_source_paths": []}],
 "created_at": "2026-10-19T10:00:00+00:00", "updated_at": "2026-10-19T10:00:00+00:00"}
```
Indexes: `knowledge_base_ids` (multikey) and `name`.

### HTTP API (`/datasets`)

| Method & path | Body | Response | Errors |
|---|---|---|---|
| `GET /datasets?knowledge_base_id=&limit=` | — | `list[DatasetSummary]` (by name) | 503 |
| `POST /datasets` | `DatasetDraft` | 201 `Dataset` | 422 unknown KB, 503 |
| `POST /datasets/import` | `DatasetFile` | 201 `Dataset` | 422, 503 |
| `GET /datasets/{dataset_id}` | — | `Dataset` | 404, 503 |
| `GET /datasets/{dataset_id}/export` | — | `DatasetFile` | 404, 503 |
| `PATCH /datasets/{dataset_id}` | `DatasetPatch` | `Dataset` | 404, 503 |
| `DELETE /datasets/{dataset_id}` | — | 204 | 404, 503 |
| `PUT /datasets/{dataset_id}/knowledge-bases` | `KnowledgeBaseAssignment` | `Dataset` | 404, 422, 503 |
| `POST /datasets/{dataset_id}/cases` | `DatasetCaseDraft` | 201 `DatasetCase` | 404, 409 limit, 503 |
| `PATCH /datasets/{dataset_id}/cases/{case_id}` | `DatasetCasePatch` | `DatasetCase` | 404, 422, 503 |
| `DELETE /datasets/{dataset_id}/cases/{case_id}` | — | 204 | 404, 503 |

### HTTP API (`/experiments`, changed)

`POST /experiments` takes the new `ExperimentRequest` and returns 202 `ExperimentSubmission` (unchanged). The new errors are:
- 404: unknown dataset
- 409: dataset not assigned, or empty selection
- 400: unknown case ids
- 404 / 409: KB unknown or not ingested (existing)

`GET /experiments/{id}` and `/comparison` add 410 for unreadable payloads.
