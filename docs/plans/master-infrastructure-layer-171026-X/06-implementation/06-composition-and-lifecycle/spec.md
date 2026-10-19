# Composition, Config & Lifecycle Implementation

## Overview

This module wires the infrastructure layer into `composition.py`:
- store getters resolve the active connection on every call;
- caches that hold a store include the store's revision key;
- the lifespan prepares, seeds and closes;
- the side effects of switching connections (vector store reindex, database seed and copy) live in one application module.

It also covers config, dependencies, `.env.example` and docker-compose.

## Files to Modify/Create

- `config.py`
  - Remove `neo4j_uri`, `neo4j_user`, `neo4j_password`.
  - Add `vector_store_connection_id: str | None = None`, `database_connection_id: str | None = None`, `graph_store_connection_id: str | None = None`.
  - Keep `chroma_host`, `chroma_port`, `history_database_path` and `evaluation_datasets_directory`.
- `composition.py`: new getters, resolved store getters, re-keyed caches and lifespan changes (below).
- `application/infrastructure/switching.py` (new):
  - `apply_infrastructure_change(changes, *, app_state, copy_database_data, ...) -> InfrastructureChange`;
  - `reindex_knowledge_bases(...)`;
  - `activate_database(...)`.
- `api/evaluations/router.py`: use `get_app_database` instead of `load_dataset`.
- `pyproject.toml` / `uv.lock`: run `uv add sqlalchemy "psycopg[binary]" pymongo qdrant-client pgvector weaviate-client pinecone`.
- `.env.example`:
  - Replace the `NEO4J_*` block with an "Infraestructura" block covering every variable in the catalog table, all commented out except `NEO4J_URI` and `NEO4J_PASSWORD`, which stay set as today.
  - Add `VECTOR_STORE_CONNECTION_ID`, `DATABASE_CONNECTION_ID` and `GRAPH_STORE_CONNECTION_ID`.
  - Keep the Spanish comment style of the file.
- `docker-compose.yml`
  - Remove the `rag-data` service.
  - Add `qdrant` (`qdrant/qdrant`, 6333; profile `qdrant`), `weaviate` (`cr.weaviate.io/semitechnologies/weaviate`, 8080 and 50051, `DEFAULT_VECTORIZER_MODULE: none`; profile `weaviate`), `postgres-app` (`pgvector/pgvector:pg17`, host port `5433`; profile `postgres`) and `mongodb` (`mongo:8`, 27017; profile `mongodb`), each with a named volume and a healthcheck.
  - Neo4j and Chroma stay without a profile.

## Implementation Guidelines

### New singletons (orientative)

```python
@lru_cache
def get_infrastructure_connection_service() -> InfrastructureConnectionService:
    settings = get_settings()
    return InfrastructureConnectionService(
        settings=settings,
        store=SQLiteInfrastructureConnectionStore(settings.provider_connections_database_path),
        cipher=build_secret_cipher(settings.provider_secrets_master_keys),
        # import discover_environment_connections from infrastructure.connections.environment_connections
        # aliased as discover_infrastructure_connections (the provider one keeps its name)
        environment_connections=discover_infrastructure_connections(read_provider_environment()),
        builtin_connections=builtin_connections(settings),
    )


@lru_cache
def get_infrastructure_resolver() -> InfrastructureResolver:
    return InfrastructureResolver(connections=get_infrastructure_connection_service())


@lru_cache
def get_infrastructure_factory() -> InfrastructureFactory:
    return InfrastructureFactory(connections=get_infrastructure_connection_service())
```

`build_secret_cipher` is called twice, once for providers and once here. That is acceptable: it is cheap and deterministic. Do not share a cached cipher getter unless one already exists.

### Resolved store getters (these replace the `@lru_cache` singletons)

```python
def get_vector_store() -> VectorStore:
    key = get_infrastructure_resolver().resolve(InfrastructureKind.VECTOR_STORE)
    return get_infrastructure_factory().vector_store(key)


def get_graph_store() -> GraphStore | None:
    return get_infrastructure_factory().graph_store(
        get_infrastructure_resolver().resolve(InfrastructureKind.GRAPH_STORE)
    )


def get_app_database() -> AppDatabase:
    key = get_infrastructure_resolver().resolve(InfrastructureKind.DATABASE)
    return get_infrastructure_factory().app_database(key)


def get_execution_history() -> ExecutionHistory:
    return get_app_database().history
```

FastAPI `Depends(get_vector_store)` and all `dependency_overrides` keep working, because the function identities stay the same.

### Re-keyed caches

Every cached object that captures a store must include that store's key:

```python
@lru_cache(maxsize=CACHED_DEPENDENCY_SETS)
def get_vector_retriever(
    embedding_key: ResolvedRoleKey, vector_store_key: InfrastructureKey
) -> VectorRetriever:
    factory = get_infrastructure_factory()
    return VectorRetriever(
        get_provider_factory().embeddings(embedding_key),
        factory.vector_store(vector_store_key),
        tracing=get_tracing(),
    )


@lru_cache(maxsize=CACHED_DEPENDENCY_SETS)
def get_graph_retriever(
    embedding_key: ResolvedRoleKey, infrastructure_key: ResolvedInfrastructureKey
) -> GraphRetriever | None:
    graph_store = get_infrastructure_factory().graph_store(infrastructure_key.graph_store)
    if graph_store is None:
        return None
    ...


@lru_cache(maxsize=CACHED_DEPENDENCY_SETS)
def _strategy_deps_for_key(
    providers_key: ResolvedProvidersKey, infrastructure_key: ResolvedInfrastructureKey
) -> StrategyDeps: ...


def get_strategy_deps(resolved: ResolvedProviders) -> StrategyDeps:
    infrastructure_key = get_infrastructure_resolver().resolve_strategy_key()
    return replace(
        _strategy_deps_for_key(resolved.key, infrastructure_key),
        providers_used=list(resolved.provenance),
    )


@lru_cache(maxsize=CACHED_DEPENDENCY_SETS)
def get_ingestion_pipeline(
    embedding_key: ResolvedRoleKey, infrastructure_key: ResolvedInfrastructureKey
) -> IngestionPipeline: ...
```

- `get_bm25_retriever` and `get_hybrid_retriever` take the same extra key.
- Every caller of `get_ingestion_pipeline` (`api/knowledge_bases/dependencies.py`, `_bootstrap`, the index build path) passes `get_infrastructure_resolver().resolve_strategy_key()`. Find them with `grep -rn get_ingestion_pipeline`.
- `get_evaluation_deps` holds no store, so it is unchanged.

### Lifespan

The new and changed steps, in order:

1. After `_prepare_providers(app)`, call `_prepare_infrastructure(app)`, wrapped in try/except with `logger.exception("infrastructure_preparation_failed")`. It:
   - runs `infrastructure_connections.rotate_secrets()` and logs `infrastructure_secrets_rotated` / `infrastructure_secrets_not_rotated`;
   - logs `graph_store_disabled` once when `resolver.graph_enabled()` is false;
   - runs `seed_evaluation_datasets(get_app_database().datasets, settings.evaluation_datasets_directory)` and logs `evaluation_datasets_seeded` with the count.
2. `app.state.reindex_lock = threading.Lock()` and `app.state.database_copy = DatabaseCopyTracker()`.
3. In `_bootstrap`, get the stores through `overridden_provider(app, get_vector_store)()` and `overridden_provider(app, get_graph_store)()`; the graph may be `None`. The pipeline comes from the new key.
4. After `yield`, call `overridden_provider(app, get_infrastructure_factory)().close_all()` before `tracing.shutdown()`.

### Switching side effects (`application/infrastructure/switching.py`)

```python
def reindex_knowledge_bases(
    *,
    lock: Lock,
    settings,
    resolve_embedding,
    build_pipeline,
    vector_store_provider,
    graph_store_provider,
    tracing,
) -> None:
    with lock:
        logger.info("vector_store_reindex_started")
        try:
            embedding_key = resolve_embedding()
        except BOOTSTRAP_SKIPPING_ERRORS as error:
            logger.warning("vector_store_reindex_skipped", error=str(error))
            return
        summary = bootstrap_knowledge_bases(
            settings, build_pipeline(embedding_key), vector_store_provider(), graph_store_provider()
        )
        tracing.flush()
        logger.info(
            "vector_store_reindex_finished",
            ingested=len(summary.ingested),
            failed=len(summary.failed),
        )
```

- Move `BOOTSTRAP_SKIPPING_ERRORS` from `composition.py` into this module or a shared one, and import it back into `composition.py` so it is not duplicated.
- Pass `composition` callables in as arguments rather than importing `composition` from `application/`, because the layer rule says the application layer never imports composition.

```python
def activate_database(
    *,
    previous: AppDatabase,
    current: AppDatabase,
    previous_id: str,
    current_id: str,
    copy_data: bool,
    tracker: DatabaseCopyTracker,
    datasets_directory: Path,
) -> None:
    if copy_data:
        tracker.start(previous_id, current_id)
        try:
            executions, datasets = copy_app_data(previous, current)
        except Exception as error:
            logger.exception("database_copy_failed", source=previous_id, target=current_id)
            tracker.fail(str(error))
            return
        tracker.finish(executions, datasets)
        logger.info("database_copy_finished", executions=executions, datasets=datasets)
    seed_evaluation_datasets(current.datasets, datasets_directory)
```

The API layer (module 07) orchestrates `PUT /infrastructure/defaults`:

1. Capture the *previous* `AppDatabase` client through the factory, **before** saving.
2. Call `connections.update_defaults(request.active)`.
3. For each kind whose active id changed:
   - **vector store**: `background_tasks.add_task(reindex_knowledge_bases, ...)`;
   - **database**: when `copy_database_data` is set, call `tracker.start(...)` synchronously first so a 409 surfaces in the response. Then `background_tasks.add_task(activate_database, ...)`;
   - **graph store**: no side effect. The next request resolves the new graph key; existing graph data is not migrated.

## Dependencies

- Modules 01–05.
- `bootstrap_knowledge_bases` (`application/knowledge_bases/bootstrap.py`), with the signature from module 05.

## Integration Notes

- `api/evaluations/router.py`: replace `load_dataset(settings.evaluation_datasets_directory, request.dataset_id)` with `app_database.datasets.get(request.dataset_id)`, where `app_database: AppDatabase = Depends(get_app_database)`. Remove the now-unused `settings` dependency if nothing else in that handler uses it.
- `api/health.py` (module 05) imports `get_app_database` from here.
- Module 07 imports `get_infrastructure_connection_service`, `get_infrastructure_resolver`, `get_infrastructure_factory`, `get_app_database`, `get_vector_store` and `get_graph_store`.
