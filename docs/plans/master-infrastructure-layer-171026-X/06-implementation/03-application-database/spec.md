# App Database Implementation

## Overview

This module makes the app's own records selectable between SQLite, PostgreSQL and MongoDB. The records are the execution history and the evaluation datasets. SQLite and PostgreSQL share one SQLAlchemy Core implementation; MongoDB uses pymongo. The module also provides dataset seeding from JSON files and a copy job between databases.

## Files to Modify/Create

- `infrastructure/history/base.py`: add `iter_all(self) -> Iterator[StoredExecution]` to `ExecutionHistory`.
- `infrastructure/history/sqlite_store.py`: **delete**. It is replaced by `infrastructure/database/sql/history.py`.
- `infrastructure/history/schema.sql`: **delete**. Its schema moves to `infrastructure/database/sql/tables.py`.
- `infrastructure/database/__init__.py` (new).
- `infrastructure/database/base.py` (new): `EvaluationDatasetStore` and `AppDatabase` Protocols (see `03-design.md`).
- `infrastructure/database/errors.py` (new): `AppDatabaseError(RuntimeError)`. `ExecutionHistoryError` stays for history failures, so the existing 503 mapping keeps working.
- `infrastructure/database/sql/__init__.py`, `tables.py`, `history.py`, `datasets.py`, `app_database.py` (new).
- `infrastructure/database/mongo/__init__.py`, `history.py`, `datasets.py`, `app_database.py` (new).
- `infrastructure/datasets.py`: remove `load_dataset`. Add `read_dataset_files(directory: Path) -> list[EvaluationDataset]`, which validates every `*.json` with `EvaluationDataset.model_validate_json`. Keep `select_cases`, `DATASET_ID_PATTERN` and `DATASET_FILE_SUFFIX`.
- `application/infrastructure/app_data.py` (new):
  - `seed_evaluation_datasets(store, directory) -> int`;
  - `copy_app_data(source: AppDatabase, target: AppDatabase) -> tuple[int, int]`;
  - the `DatabaseCopyTracker` class.

## Implementation Guidelines

### SQLAlchemy Core tables (`sql/tables.py`)

The `executions` table must match today's `schema.sql` exactly so that existing `data/rag.sqlite3` files open unchanged.

```python
METADATA = MetaData()

EXECUTIONS = Table(
    "executions",
    METADATA,
    Column("execution_id", Text, primary_key=True),
    Column("kind", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("question", Text, nullable=False),
    Column("knowledge_base_ids", Text, nullable=False),  # JSON list
    Column("strategies", Text, nullable=False),  # JSON list
    Column("index_ids", Text, nullable=False),  # JSON list
    Column("run_count", Integer, nullable=False),
    Column("scored_count", Integer, nullable=False),
    Column("passed_count", Integer, nullable=False),
    Column("created_at", Text, nullable=False),  # ISO-8601, text-sortable
    Column("finished_at", Text),
    Column("payload", Text, nullable=False),
    CheckConstraint("kind IN ('batch', 'evaluation', 'single')", name="executions_kind_check"),
)
Index("executions_by_created_at", EXECUTIONS.c.created_at.desc())

EVALUATION_DATASETS = Table(
    "evaluation_datasets",
    METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)
```

### Upsert helper (dialect-aware)

```python
def upsert(connection: Connection, table: Table, row: dict[str, object]) -> None:
    insert_function = sqlite_insert if connection.dialect.name == "sqlite" else postgresql_insert
    primary_key_columns = [column.name for column in table.primary_key.columns]
    statement = insert_function(table).values(row)
    statement = statement.on_conflict_do_update(
        index_elements=primary_key_columns,
        set_={name: statement.excluded[name] for name in row if name not in primary_key_columns},
    )
    connection.execute(statement)
```

### `SqlExecutionHistory(engine: Engine)`

- `save`: build the row exactly as today's `SQLiteExecutionHistory.save` (`summary.model_dump(mode="json")`, the JSON list columns via `json.dumps`, then `payload`), then call `upsert` inside `engine.begin()`.
- `list_summaries(limit, kind)`: `select(*list columns).order_by(created_at.desc()).limit(limit)`, adding `.where(kind == kind)` when a kind is given.
- `get(id)`: raises `UnknownExecutionError` when there is no row.
- `iter_all()`: `select(*all columns)` with `execution_options(yield_per=500)`, yielding `StoredExecution`.
- Wrap `SQLAlchemyError` in `ExecutionHistoryError` with the same message shapes as today.
- Move `_summary_from_row` here, accepting a `RowMapping`.

### `SqlEvaluationDatasetStore(engine)`

- `get`: if there is no row, raise `UnknownEvaluationDatasetError(dataset_id)`.
- `save`: upsert `{dataset_id, knowledge_base_id, payload=dataset.model_dump_json(), updated_at=now ISO}`.
- `list_ids`.
- `iter_all`.

### `SqlAppDatabase`

```python
class SqlAppDatabase:
    def __init__(self, engine: Engine) -> None:
        METADATA.create_all(engine)  # CREATE TABLE IF NOT EXISTS semantics
        self._engine = engine
        self._history = SqlExecutionHistory(engine)
        self._datasets = SqlEvaluationDatasetStore(engine)

    @classmethod
    def for_sqlite(cls, database_path: Path) -> "SqlAppDatabase":
        database_path.parent.mkdir(parents=True, exist_ok=True)
        engine = create_engine(f"sqlite:///{database_path}", connect_args={"timeout": 10.0})
        event.listen(engine, "connect", _enable_write_ahead_logging)  # PRAGMA journal_mode=WAL
        return cls(engine)

    @classmethod
    def for_postgres(cls, database_url: str) -> "SqlAppDatabase":
        return cls(create_engine(psycopg_url(database_url), pool_pre_ping=True))

    def is_reachable(self) -> bool:  # SELECT 1, False on SQLAlchemyError
        ...
    def close(self) -> None:
        self._engine.dispose()
```

`psycopg_url(url)` rewrites the `postgres://` and `postgresql://` schemes to `postgresql+psycopg://`. Put it in `sql/app_database.py`, since the pgvector adapter (module 04) reuses it.

Wrap engine creation and `create_all` failures in `AppDatabaseError(f"could not open app database: {error}")`.

### Mongo (`mongo/*`)

```python
class MongoAppDatabase:
    def __init__(
        self, database_url: str, database_name: str = DEFAULT_MONGODB_DATABASE_NAME
    ) -> None:
        self._client = MongoClient(
            database_url, serverSelectionTimeoutMS=SERVER_SELECTION_TIMEOUT_MS
        )
        database = self._client[database_name]
        self._history = MongoExecutionHistory(database[EXECUTIONS_COLLECTION])
        self._datasets = MongoEvaluationDatasetStore(database[EVALUATION_DATASETS_COLLECTION])

    def is_reachable(self) -> bool:  # self._client.admin.command("ping")
        ...
    def close(self) -> None:
        self._client.close()
```

- `MongoExecutionHistory.__init__` calls `collection.create_index([("created_at", DESCENDING)])`.
- `save`: `replace_one({"_id": id}, document, upsert=True)`, where the document is `summary.model_dump(mode="json")` plus `_id` and `payload`. Lists stay native arrays.
- `list_summaries`: `find(filter, projection={"payload": 0}).sort("created_at", -1).limit(limit)`. Pop `_id` and validate with `ExecutionSummary`.
- `get`: `find_one({"_id": id})`, raising `UnknownExecutionError` when there is no document.
- `iter_all`: `find({})`.
- Wrap `PyMongoError` in `ExecutionHistoryError`. The dataset store uses the same pattern, with `_id = dataset_id`.

Constants: `DEFAULT_MONGODB_DATABASE_NAME = "rag"`, `SERVER_SELECTION_TIMEOUT_MS = 5000`.

### App data operations (`application/infrastructure/app_data.py`)

```python
def seed_evaluation_datasets(store: EvaluationDatasetStore, directory: Path) -> int:
    existing_ids = set(store.list_ids())
    missing = [
        dataset
        for dataset in read_dataset_files(directory)
        if dataset.dataset_id not in existing_ids
    ]
    for dataset in missing:
        store.save(dataset)
    return len(missing)


def copy_app_data(source: AppDatabase, target: AppDatabase) -> tuple[int, int]:
    executions_copied = 0
    for execution in source.history.iter_all():
        target.history.save(execution)
        executions_copied += 1
    datasets_copied = 0
    for dataset in source.datasets.iter_all():
        target.datasets.save(dataset)
        datasets_copied += 1
    return executions_copied, datasets_copied
```

`DatabaseCopyTracker` (one instance in `app.state.database_copy`):
- `latest() -> DatabaseCopyStatus | None`.
- `start(source_id, target_id) -> None`: raises `DatabaseCopyInProgressError(RuntimeError)` when the latest copy is `running`. Add that error to `application/infrastructure/errors.py` (new).
- `finish(executions, datasets)` and `fail(error: str)`.
- Guarded by a `threading.Lock`.

## Dependencies

- `sqlalchemy>=2.0.36`, `psycopg[binary]>=3.2` and `pymongo>=4.10`, added via `uv add`.
- `domain/evaluation/schemas.py` (`EvaluationDataset`) and `domain/evaluation/errors.py` (`UnknownEvaluationDatasetError`).
- `infrastructure/history/schemas.py` and `infrastructure/history/errors.py`, which are unchanged.

## Integration Notes

- Module 02's factory builds `SqlAppDatabase.for_sqlite(Path(value("path")))`, `SqlAppDatabase.for_postgres(value("database_url"))` and `MongoAppDatabase(value("database_url"), value("database_name") or "rag")`.
- In module 06, `get_execution_history()` returns `get_app_database().history`, so `application/execution_history.py`, `application/jobs/*` and `api/history/router.py` stay unchanged.
- In module 06, `/evaluations` calls `app_database.datasets.get(request.dataset_id)`, and the existing `UnknownEvaluationDatasetError` → 404 mapping stays.
- `docker-compose.yml`'s `rag-data` service mounted `infrastructure/history/schema.sql`. Remove the service in module 06.
