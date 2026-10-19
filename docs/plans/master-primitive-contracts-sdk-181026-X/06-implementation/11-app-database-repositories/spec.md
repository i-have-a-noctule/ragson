# App Database Repositories Implementation

## Overview

Unify the server's persistence layer under `rag_server/infrastructure/app_database/`: `AppDatabase(ManagedClient)`, `ExecutionHistoryStore` and `EvaluationDatasetStore` ABCs with template methods that wrap vendor errors uniformly; SQL and Mongo implementations as hooks; history schemas no longer import the application layer.

## Files to Modify/Create

- `rag_server/infrastructure/app_database/base.py` — `AppDatabase`, `ExecutionHistoryStore`, `EvaluationDatasetStore` ABCs (merges `infrastructure/database/base.py` + `infrastructure/history/base.py`).
- `rag_server/infrastructure/app_database/schemas.py` — `AppDatabaseName`, `ExecutionKind`, `ExecutionSummary`, `ExecutionSummaryQuery`, `StoredExecution` (from `infrastructure/history/schemas.py`). `SingleExecution` and `ExecutionRecord` move to `rag_server/application/execution/schemas.py` (they reference `BatchJobSnapshot`/`EvaluationJob`; this removes the infrastructure → application import at `infrastructure/history/schemas.py:6`).
- `rag_server/infrastructure/app_database/errors.py` — `AppDatabaseError` root (`RagSdkError` subclass is not appropriate: server-side; root on `Exception`), `AppDatabaseOperationError(AppDatabaseError, ManagedClientOperationError)`, `UnknownExecutionError(AppDatabaseError, KeyError)` with `__init__(*, execution_id)`, `UnknownEvaluationDatasetError(AppDatabaseError, KeyError)` with `__init__(*, dataset_id)` (moved from SDK evaluation errors), `ExecutionHistoryError` and `EvaluationDatasetStoreError` deleted (folded into `AppDatabaseOperationError` with `operation=`).
- `rag_server/infrastructure/app_database/sql/{app_database,history,datasets,tables,upsert}.py`, `mongo/{app_database,history,datasets}.py` — hooks.
- Delete `infrastructure/history/` and `infrastructure/database/` remnants after the merge.
- Callers: `application/execution/execution_history.py`, `application/infrastructure/app_data.py`, `application/infrastructure/switching.py`, `application/infrastructure/factory.py`, `api/history/router.py`, `api/evaluations/router.py`, `api/health.py`, `composition.py:170-176`, tests (`test_history.py`, `test_infrastructure.py`).

## Implementation Guidelines

### ABCs

```python
# rag_server/infrastructure/app_database/base.py
class ExecutionHistoryStore(ABC):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ()

    @final
    def save(self, execution: StoredExecution) -> None:
        with operation_errors_wrapped(self, "save_execution"):
            self._save(execution)

    @final
    def get(self, execution_id: str) -> StoredExecution:
        with operation_errors_wrapped(self, "get_execution"):
            execution = self._get(execution_id)
        if execution is None:
            raise UnknownExecutionError(execution_id=execution_id)
        return execution

    @final
    def list_summaries(self, query: ExecutionSummaryQuery) -> tuple[ExecutionSummary, ...]: ...

    @final
    def iter_all(self) -> Iterator[StoredExecution]: ...

    @abstractmethod
    def _save(self, execution: StoredExecution) -> None: ...
    @abstractmethod
    def _get(self, execution_id: str) -> StoredExecution | None: ...
    @abstractmethod
    def _list_summaries(self, query: ExecutionSummaryQuery) -> Sequence[ExecutionSummary]: ...
    @abstractmethod
    def _iter_all(self) -> Iterator[StoredExecution]: ...


class EvaluationDatasetStore(ABC):
    # save / get (raises UnknownEvaluationDatasetError on None) / list_ids (sorted tuple) / iter_all
    ...


class AppDatabase(ManagedClient):
    family: ClassVar[str] = "app_database"
    name: ClassVar[AppDatabaseName]

    @property
    @abstractmethod
    def history(self) -> ExecutionHistoryStore: ...

    @property
    @abstractmethod
    def datasets(self) -> EvaluationDatasetStore: ...
```

- Hooks return `None` for "not found"; the base raises the typed unknown error — uniform across SQL and Mongo (today each implementation raises its own way).
- `operation_errors_wrapped(store, operation)` is a module-level context manager in `base.py`'s sibling `rag_server/infrastructure/app_database/operations.py` (keeps `base.py` ABC-only), converting `store.vendor_errors` into `AppDatabaseOperationError(client=type(store).__name__, operation=operation, cause=str(error))`.
- `iter_all` wraps errors per yielded item: implement with a generator that enters the context manager around `next()` on the hook iterator.
- `ExecutionSummaryQuery(FrozenModel)`: `limit: int = Field(gt=0, le=MAXIMUM_HISTORY_PAGE_SIZE)`, `kind: ExecutionKind | None = None` (replaces `list_summaries(*, limit, kind)`); `MAXIMUM_HISTORY_PAGE_SIZE` = the limit the history router enforces today (copy the value).
- `ExecutionSummary.status: str` → `ExecutionStatus`, a `Literal` defined in `app_database/schemas.py` (infrastructure must not import `application.jobs.schemas.JobStatus`). Its values are every status string the summary builders in `application/execution/execution_history.py` write today (the `JobStatus` values plus the single-run status) — read them from that file. `execution_history.py` maps `JobStatus` → `ExecutionStatus` via `.value`.
- `ExecutionSummary` list fields → tuples.

### Implementations

| Class | `vendor_errors` | Constructor (keyword-only) |
|---|---|---|
| `SqlAppDatabase(AppDatabase)` | `(SQLAlchemyError,)` | `__init__(*, engine: Engine, tracing=None)`; classmethods `for_sqlite(*, database_path)` / `for_postgres(*, database_url)` stay (alternate constructors are not new operations) |
| `SqlExecutionHistoryStore(ExecutionHistoryStore)` (was `SqlExecutionHistory`) | `(SQLAlchemyError,)` | `(*, engine)` |
| `SqlEvaluationDatasetStore` | `(SQLAlchemyError,)` | `(*, engine)` |
| `MongoAppDatabase(AppDatabase)` | `(PyMongoError,)` | `(*, database_url, database_name=DEFAULT_MONGODB_DATABASE_NAME, tracing=None)` |
| `MongoExecutionHistoryStore` | `(PyMongoError,)` | `(*, collection)` |
| `MongoEvaluationDatasetStore` | `(PyMongoError,)` | `(*, collection)` |

- `AppDatabaseName(StrEnum)`: `SQLITE = "sqlite"`, `POSTGRES = "postgres"`, `MONGODB = "mongodb"`; `SqlAppDatabase.name` is an instance-independent ClassVar, so the SQL class uses `name = AppDatabaseName.SQLITE` and `for_postgres` returns a `PostgresAppDatabase(SqlAppDatabase)` subclass with `name = AppDatabaseName.POSTGRES` (two names, one implementation; no behaviour override).
- `DEFAULT_MONGODB_DATABASE_NAME` lives only in `mongo/app_database.py`; delete the duplicate in `application/infrastructure/factory.py:32` (import it).
- `_ping`: SQL `SELECT 1`, Mongo `admin.command("ping")`; `_server_version`: SQL dialect `server_version_info` (SQLite returns `sqlite3.sqlite_version`), Mongo `server_info()["version"]`; `_close`: `engine.dispose()` / `client.close()`.
- Pydantic `ValidationError` when reading stored payloads is not a vendor error: it propagates as-is (corrupt rows are a programmer/data error; today it already propagates).

## Dependencies

- Module 02 (`ManagedClient`, `ManagedClientOperationError`), module 08 (`RAGResult`), module 09 (`AnswerEvaluation`).

## Integration Notes

- `copy_app_data(source, target)` and `seed_evaluation_datasets(store, directory)` keep their signatures but type against the ABCs.
- `api/health.py` uses `app_database.is_reachable()` (same method as stores).
