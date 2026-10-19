# Technical Design

All backend paths are relative to `rag-backend/`, frontend paths to `rag-frontend/`.

## Architecture Decisions

1. **The infrastructure layer mirrors the provider layer, with fewer moving parts.** It has a catalog of types, three connection sources (`builtin:`, `env:`, `usr_`), a SQLite control-plane store, a service, a resolver and a factory with a revision-keyed cache. It has no roles, capabilities or models. Instead there is **one active connection per kind**.
2. **The control plane stays in local SQLite.** New tables live in the file at `Settings.provider_connections_database_path` (`data/providers.sqlite3`) and use the same raw `sqlite3` style as `infrastructure/providers/sqlite_connection_store.py`.
3. **The app database is a bundle of two ports**, `ExecutionHistory` (existing) and `EvaluationDatasetStore` (new), with a single `AppDatabase` facade per connection.
   - SQLite and Postgres share one SQLAlchemy Core implementation. Mongo has its own pymongo implementation.
   - All calls stay sync.
4. **The vector store contract does not change.** The `VectorStore` Protocol in `infrastructure/stores/base.py` gains only `close()`.
   - Backends without native collection-level metadata (Qdrant, Weaviate, Pinecone) keep a **catalog** inside the same store: a reserved collection, namespace or index holding `{name, metadata_json}`.
   - pgvector uses a catalog table.
5. **The graph is optional end to end**: `GraphStore | None` everywhere.
   - Strategies declare `requires_graph`.
   - Availability is computed from whether the graph is enabled and is exposed on the parameter catalog.
6. **Hot swap uses revision keys.**
   - `InfrastructureKey(connection_id, revision)` is part of every composition cache key that captures a store.
   - The factory evicts on the change listener and moves the evicted client to a retired list, which is closed in the lifespan shutdown.
7. **Switching a connection has side effects, handled in the application layer**:
   - Activating a new vector store re-ingests the knowledge bases in the background.
   - Activating a new database seeds the datasets and optionally copies data.
   - Both run as FastAPI `BackgroundTasks` and are serialized with a `threading.Lock` held in `app.state`.
8. **Neo4j defaults are removed.** The graph is enabled only when the resolver returns a graph connection.

## Patterns & Conventions

Mirror these existing files exactly:

| New thing | Mirror |
|---|---|
| Type catalog `INFRASTRUCTURE_CATALOG` | `infrastructure/providers/registry.py` (`PROVIDER_CATALOG`, `MappingProxyType`) |
| Env discovery | `infrastructure/providers/environment_connections.py` (`_is_activated`, `discover_environment_connections`) |
| Builtin connections | `infrastructure/providers/builtin_connections.py` |
| SQLite control-plane store | `infrastructure/providers/sqlite_connection_store.py` (0700/0600 perms, WAL, a new connection per call, `importlib.resources` schema) |
| Service | `application/providers/service.py` (keyword-only deps, `_validated_*` module functions, `add_change_listener`/`_notify_changed`, read-only guards) |
| Factory and cache | `application/providers/factory.py` (`OrderedDict` LRU + lock, `evict_connection`, revision check in `_current_credentials`) |
| Connection test | `application/providers/connection_testing.py` (`perf_counter`, `redact_secrets`, `run_and_store_connection_test` background wrapper) |
| Router | `api/providers/router.py` (`InputRedactingRoute`, `admin_only`, `with infrastructure_errors_to_http():`) |
| Error mapping | `api/providers/dependencies.py::provider_errors_to_http` (tuples of errors → status) |
| Errors | one `errors.py` per package; `KeyError` subclasses override `__str__`; lowercase English messages that include the fix |
| Logging | `get_logger(__name__)`, snake_case `<subject>_<past verb>` events with kwargs (`infrastructure_connection_created`, `vector_store_reindex_started`, …); never log secrets |
| Models | frozen dataclasses for internal values and specs; pydantic `ConfigDict(frozen=True)` for views; requests add `extra="forbid"`; enums are `StrEnum` |
| Optional imports | deferred inside the adapter `__init__` or the factory builder, with `# noqa: PLC0415` (see `composition.get_tracing`) |
| Frontend section | `src/components/providers/*` (`ProvidersSection`, `ConnectionCard`, `ConnectionForm` drawer, `StatusBadge`), `src/hooks/useProviders.ts`, `src/lib/providers/schemas.ts` |

Ruff limits apply: line length 100, max-complexity 10. No abbreviations, and the exception variable is always named `error`.

## Dependencies

Add with `uv add` (never edit `uv.lock` by hand). Use the latest stable version of each at implementation time; these floors are the minimum:

| Package | Floor | Used by |
|---|---|---|
| `sqlalchemy` | `>=2.0.36` | SQL app database (Core only) and pgvector adapter |
| `psycopg[binary]` | `>=3.2` | Postgres driver (`postgresql+psycopg://`) |
| `pymongo` | `>=4.10` | Mongo app database |
| `qdrant-client` | `>=1.12` | Qdrant adapter |
| `pgvector` | `>=0.3.6` | `pgvector.sqlalchemy.Vector` column type |
| `weaviate-client` | `>=4.9` | Weaviate adapter (v4 collections API) |
| `pinecone` | `>=5.4` | Pinecone adapter (serverless) |

Existing: `chromadb` 1.5.9, `neo4j` 6.4.0, `cryptography` 50.0.2, `pydantic` 2.13.5, `fastapi` 0.142.2.

## Integration Points

- `config.py::Settings`
  - Remove `neo4j_uri`, `neo4j_user`, `neo4j_password`.
  - Add `vector_store_connection_id: str | None = None`, `database_connection_id: str | None = None`, `graph_store_connection_id: str | None = None`.
  - Keep `chroma_host`, `chroma_port` and `history_database_path`; they feed `builtin:chroma` and `builtin:sqlite`.
- `config.py::read_provider_environment()` is reused unchanged as the raw env map for infra discovery.
- `composition.py`:
  - `get_vector_store()` and `get_graph_store()` are no longer `@lru_cache` singletons. They resolve the active key on every call and return the cached client from `get_infrastructure_factory()`.
  - `get_execution_history()` changes the same way and becomes `get_app_database().history`.
  - `get_vector_retriever` / `get_bm25_retriever` / `get_hybrid_retriever` / `get_graph_retriever` / `_strategy_deps_for_key` / `get_ingestion_pipeline` take an extra `InfrastructureKey` (or `ResolvedInfrastructureKey`) argument.
  - `get_strategy_deps(resolved)` resolves the infra key internally, so `api/rag/dependencies.py` and `api/evaluations/dependencies.py` keep their call sites.
- `domain/strategies/base.py::StrategyDeps`: `graph_store: GraphStore | None`, `graph_retriever: GraphRetriever | None`.
- `domain/strategies/base.py::RAGStrategy`: `requires_graph: ClassVar[bool] = False`; `KnowledgeGraphRAGStrategy.requires_graph = True`.
- `domain/strategies/registry.py::build_strategy` raises `StrategyUnavailableError` when the strategy requires a graph and `deps.graph_store is None`.
- `application/execution.py::describe_strategy_parameters(graph_enabled: bool)` fills `available` and `unavailable_reason`.
- `application/ingestion/pipeline.py::IngestionPipeline(graph_store: GraphStore | None)` skips the graph steps when it is `None`.
- `application/knowledge_bases/bootstrap.py::bootstrap_knowledge_bases(..., graph_store: GraphStore | None)`.
- `api/health.py` reports the database and treats the graph as `None` when it is disabled.
- `api/evaluations/router.py`: `load_dataset(settings.evaluation_datasets_directory, id)` becomes `app_database.datasets.get(id)`.
- `main.py`: `app.include_router(infrastructure_router)`.
- Frontend:
  - `src/lib/api.ts`: new functions, and `getHealth` validation.
  - `src/hooks/useBackendConnection.ts`: health text.
  - `src/components/App.tsx`: `useInfrastructure()` and the side note.
  - `src/components/experiment/ExperimentSettings.tsx` and `src/components/shell/CommandPalette.tsx`: strategy availability.
  - `src/lib/run/requests.ts`: filter out unavailable strategies.

## Data Structures

### Domain: `domain/infrastructure/schemas.py`

```python
class InfrastructureKind(StrEnum):
    VECTOR_STORE = "vector_store"
    DATABASE = "database"
    GRAPH_STORE = "graph_store"
```

### Infrastructure: `infrastructure/connections/schemas.py`

```python
class InfrastructureType(StrEnum):
    CHROMA = "chroma"
    QDRANT = "qdrant"
    PGVECTOR = "pgvector"
    WEAVIATE = "weaviate"
    PINECONE = "pinecone"
    SQLITE = "sqlite"
    POSTGRES = "postgres"
    MONGODB = "mongodb"
    NEO4J = "neo4j"


@dataclass(frozen=True)
class InfrastructureTypeSpec:
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind
    display_name: str
    credential_fields: tuple[
        CredentialFieldSpec, ...
    ]  # reused from infrastructure/providers/schemas.py
    environment_activation_variable_sets: tuple[tuple[str, ...], ...]
    documentation_url: str
    user_creatable: bool = True  # False for SQLITE (builtin only)


class InfrastructureConnection(BaseModel):  # frozen
    connection_id: str
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind
    display_name: str
    source: ConnectionSource  # reused enum: environment | user | builtin
    settings: dict[str, str]
    secret_hints: dict[str, str]
    revision: str = STATIC_REVISION  # "static"
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @property
    def editable(self) -> bool:
        return self.source is ConnectionSource.USER


@dataclass(frozen=True)
class InfrastructureCredentials:
    connection: InfrastructureConnection
    secret_values: dict[str, SecretStr] = field(repr=False)

    def secret(self, name: str) -> str | None: ...
    def value(self, name: str) -> str | None:  # secret if secret field else settings[name]
        ...


@dataclass(frozen=True)
class StoredInfrastructureConnection:
    connection_id: str
    infrastructure_type: InfrastructureType
    display_name: str
    settings: dict[str, str]
    secret_hints: dict[str, str]
    encrypted_secrets: bytes | None = field(repr=False)
    created_at: datetime
    updated_at: datetime

    @property
    def revision(self) -> str:
        return self.updated_at.isoformat()


class InfrastructureConnectionStatus(BaseModel):  # frozen
    state: ConnectionState  # reused: unverified|ok|failing|locked (degraded unused)
    checked_at: datetime | None = None
    latency_ms: float | None = None
    error: str | None = None
```

### Catalog: `infrastructure/connections/registry.py`

`f(name, label, kind, required, env_var, placeholder)` is shorthand for `CredentialFieldSpec`. A DSN field is a `SECRET` because it embeds the password.

| Type | Kind | Fields (name: kind, required, env var, placeholder) | Activation sets |
|---|---|---|---|
| chroma | vector_store | `host: TEXT, req, CHROMA_HOST, localhost`; `port: TEXT, req, CHROMA_PORT, 8010` | `(CHROMA_HOST,)` |
| qdrant | vector_store | `url: URL, req, QDRANT_URL, http://localhost:6333`; `api_key: SECRET, opt, QDRANT_API_KEY` | `(QDRANT_URL,)` |
| pgvector | vector_store | `database_url: SECRET, req, PGVECTOR_DATABASE_URL, postgresql://user:pass@localhost:5433/rag` | `(PGVECTOR_DATABASE_URL,)` |
| weaviate | vector_store | `url: URL, req, WEAVIATE_URL, http://localhost:8080`; `grpc_port: TEXT, opt, WEAVIATE_GRPC_PORT, 50051`; `api_key: SECRET, opt, WEAVIATE_API_KEY` | `(WEAVIATE_URL,)` |
| pinecone | vector_store | `api_key: SECRET, req, PINECONE_API_KEY`; `cloud: TEXT, opt, PINECONE_CLOUD, aws`; `region: TEXT, opt, PINECONE_REGION, us-east-1`; `index_prefix: TEXT, opt, PINECONE_INDEX_PREFIX, rag` | `(PINECONE_API_KEY,)` |
| sqlite | database | `path: TEXT, req, None, ./data/rag.sqlite3` (`user_creatable=False`) | `()` |
| postgres | database | `database_url: SECRET, req, POSTGRES_DATABASE_URL, postgresql://user:pass@localhost:5433/rag` | `(POSTGRES_DATABASE_URL,)` |
| mongodb | database | `database_url: SECRET, req, MONGODB_DATABASE_URL, mongodb://localhost:27017`; `database_name: TEXT, opt, MONGODB_DATABASE_NAME, rag` | `(MONGODB_DATABASE_URL,)` |
| neo4j | graph_store | `uri: TEXT, req, NEO4J_URI, bolt://localhost:7687`; `user: TEXT, opt, NEO4J_USER, neo4j` (adapter defaults to `neo4j`); `password: SECRET, req, NEO4J_PASSWORD`; `database: TEXT, opt, NEO4J_DATABASE` | `(NEO4J_URI, NEO4J_PASSWORD)` |

Builtin connections are derived from `Settings`:
- `builtin:chroma` uses `settings.chroma_host` and `settings.chroma_port`.
- `builtin:sqlite` uses `settings.history_database_path`.

Chroma is discovered as `env:chroma` only when `CHROMA_HOST` is set explicitly. Otherwise `builtin:chroma`, which carries the same defaults, is the fallback.

### Control-plane tables: `infrastructure/connections/schema.sql`, in `data/providers.sqlite3`

```sql
CREATE TABLE IF NOT EXISTS infrastructure_connections (
    connection_id TEXT PRIMARY KEY,
    infrastructure_type TEXT NOT NULL,
    display_name TEXT NOT NULL,
    settings TEXT NOT NULL,            -- JSON object
    secret_hints TEXT NOT NULL,        -- JSON object
    encrypted_secrets BLOB,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS infrastructure_connection_status (
    connection_id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    checked_at TEXT,
    latency_ms REAL,
    error TEXT
);
CREATE TABLE IF NOT EXISTS infrastructure_kind_defaults (
    kind TEXT PRIMARY KEY CHECK (kind IN ('vector_store', 'database', 'graph_store')),
    connection_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

### Application: `application/infrastructure/schemas.py`

```python
@dataclass(frozen=True)
class InfrastructureKey:  # hashable lru_cache key
    connection_id: str
    revision: str


@dataclass(frozen=True)
class ResolvedInfrastructureKey:  # what strategy deps / retrievers are keyed on
    vector_store: InfrastructureKey
    graph_store: InfrastructureKey | None


InfrastructureDefaultSource = Literal["user", "environment", "fallback", "none"]


@dataclass(frozen=True)
class InfrastructureDefault:
    connection_id: str | None
    source: InfrastructureDefaultSource


class InfrastructureTypeView(BaseModel):  # frozen
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind
    display_name: str
    credential_fields: list[CredentialFieldView]  # reused from application/providers/schemas.py
    environment_variables: list[str]
    documentation_url: str
    user_creatable: bool


class InfrastructureConnectionView(BaseModel):  # frozen; never secret values
    connection_id: str
    infrastructure_type: InfrastructureType
    type_display_name: str
    kind: InfrastructureKind
    display_name: str
    source: ConnectionSource
    editable: bool
    active: bool
    settings: dict[str, str]
    secret_hints: dict[str, str]
    status: InfrastructureConnectionStatus
    created_at: datetime | None
    updated_at: datetime | None


class InfrastructureDefaultsView(BaseModel):  # frozen
    active: dict[InfrastructureKind, str | None]
    sources: dict[InfrastructureKind, InfrastructureDefaultSource]


class CreateInfrastructureConnectionRequest(BaseModel):  # frozen, extra="forbid"
    infrastructure_type: InfrastructureType
    display_name: str = Field(min_length=1, max_length=80)
    settings: dict[str, str] = {}
    secrets: dict[str, SecretStr] = {}


class UpdateInfrastructureConnectionRequest(BaseModel):  # frozen, extra="forbid"
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    settings: dict[str, str] | None = None
    secrets: dict[str, SecretStr | None] | None = (
        None  # None value clears the field; a missing key keeps it
    )

    @property
    def changes_credentials(self) -> bool:
        return self.settings is not None or self.secrets is not None


class UpdateInfrastructureDefaultsRequest(BaseModel):  # frozen, extra="forbid"
    active: dict[InfrastructureKind, str | None]  # None resets the kind to its env/fallback
    copy_database_data: bool = False


DatabaseCopyState = Literal["running", "succeeded", "failed"]


class DatabaseCopyStatus(BaseModel):  # frozen
    source_connection_id: str
    target_connection_id: str
    state: DatabaseCopyState
    executions_copied: int = 0
    datasets_copied: int = 0
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None


class InfrastructureChange(BaseModel):  # returned by PUT /defaults
    defaults: InfrastructureDefaultsView
    vector_store_reindex_started: bool
    database_copy_started: bool
```

### App database ports: `infrastructure/database/base.py`

```python
class EvaluationDatasetStore(Protocol):
    def get(self, dataset_id: str) -> EvaluationDataset: ...  # raises UnknownEvaluationDatasetError
    def save(self, dataset: EvaluationDataset) -> None: ...  # upsert by dataset_id
    def list_ids(self) -> list[str]: ...
    def iter_all(self) -> Iterator[EvaluationDataset]: ...


class AppDatabase(Protocol):
    @property
    def history(self) -> ExecutionHistory: ...  # existing Protocol + iter_all()
    @property
    def datasets(self) -> EvaluationDatasetStore: ...
    def is_reachable(self) -> bool: ...
    def close(self) -> None: ...
```

`ExecutionHistory` (in `infrastructure/history/base.py`) gains `def iter_all(self) -> Iterator[StoredExecution]: ...`, which the copy job uses.

### App database SQL tables (SQLAlchemy Core, `infrastructure/database/sql/tables.py`)

- `executions`: identical to the current `infrastructure/history/schema.sql`, with all columns as `Text`/`Integer`, the `CheckConstraint` on `kind` and the `executions_by_created_at` index. This keeps existing `rag.sqlite3` files compatible.
- `evaluation_datasets`: `dataset_id Text PK`, `knowledge_base_id Text NOT NULL`, `payload Text NOT NULL` (the dataset JSON), `updated_at Text NOT NULL`.

### Mongo collections

- `executions`: `_id = execution_id`, with the summary fields stored natively (lists as arrays, timestamps as ISO strings) plus `payload` (str), and an index on `created_at` descending.
- `evaluation_datasets`: `_id = dataset_id`, plus `dataset.model_dump(mode="json")`.

### Strategy catalog: `domain/strategies/schemas.py`

```python
class StrategyParameterCatalog(BaseModel):
    strategy: StrategyName
    parameters: list[ParameterSpec]
    available: bool = True
    unavailable_reason: str | None = None
```

`GRAPH_UNAVAILABLE_REASON = "no graph store configured; add a Neo4j connection in Infrastructure"`

### Health: `api/schemas.py`

```python
class HealthStatus(BaseModel):
    status: Literal["ok", "degraded"]
    vector_store: bool
    database: bool
    graph_store: bool | None  # None = graph disabled (not configured)
```

`status` is `"ok"` when `vector_store and database and graph_store is not False`.

### API surface: `/infrastructure`

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| GET | `/infrastructure/types` | public | → `InfrastructureCatalogResponse{types, secrets_storage_available, admin_token_configured}` |
| GET | `/infrastructure/connections` | public | → `list[InfrastructureConnectionView]` |
| GET | `/infrastructure/connections/{id}` | public | → `InfrastructureConnectionView` |
| POST | `/infrastructure/connections` | admin | `CreateInfrastructureConnectionRequest` → 201 `InfrastructureConnectionView` (background test) |
| PATCH | `/infrastructure/connections/{id}` | admin | `UpdateInfrastructureConnectionRequest` → `InfrastructureConnectionView` |
| DELETE | `/infrastructure/connections/{id}` | admin | → 204 (409 if active) |
| POST | `/infrastructure/connections/{id}/test` | admin | → `InfrastructureConnectionStatus` |
| GET | `/infrastructure/defaults` | public | → `InfrastructureDefaultsView` |
| PUT | `/infrastructure/defaults` | admin | `UpdateInfrastructureDefaultsRequest` → `InfrastructureChange` |
| GET | `/infrastructure/database-copy` | public | → `DatabaseCopyStatus \| null` |
