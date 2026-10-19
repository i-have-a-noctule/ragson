# Implementation Tasks

## Task Breakdown

### 1. Connection catalog & control-plane storage ([spec](06-implementation/01-connection-catalog-and-storage/spec.md))
- [x] Create the `InfrastructureKind` enum in `domain/infrastructure/schemas.py`.
- [x] Create `infrastructure/connections/` with `schemas.py`, `errors.py`, `registry.py` (`INFRASTRUCTURE_CATALOG`, 9 types), `environment_connections.py`, `builtin_connections.py`, `base.py` (store Protocol), `sqlite_connection_store.py` and `schema.sql`.
- [x] Reuse the provider primitives (`CredentialFieldSpec`, `SecretCipher`, `secret_hint`, `ConnectionSource`, `ConnectionState`) instead of duplicating them.

### 2. Connection service, resolver & factory ([spec](06-implementation/02-connection-service-and-factory/spec.md))
- [x] Build `InfrastructureConnectionService`: CRUD, validation, encrypted secrets, status, per-kind defaults with UI > ENV > fallback precedence, and change listeners.
- [x] Build `InfrastructureResolver`: `resolve(kind)` returns `InfrastructureKey | None`, and `resolve_strategy_key()`.
- [x] Build `InfrastructureFactory`: LRU cache keyed by `InfrastructureKey`, eviction to a retired list, `close_all()`.
- [x] Add `connection_testing.py`: reachability probe and background wrapper.
- [x] Add `rotate_secrets()` for infra connections and hook it into startup next to the provider rotation.

### 3. App database: SQLite / Postgres / Mongo ([spec](06-implementation/03-application-database/spec.md))
- [x] Add the `EvaluationDatasetStore` and `AppDatabase` Protocols, and `ExecutionHistory.iter_all()`.
- [x] Implement SQLAlchemy Core tables plus `SqlExecutionHistory`, `SqlEvaluationDatasetStore` and `SqlAppDatabase` (SQLite and Postgres).
- [x] Implement `MongoExecutionHistory`, `MongoEvaluationDatasetStore` and `MongoAppDatabase`.
- [x] Add dataset seeding from `evaluation_datasets/*.json` (`seed_evaluation_datasets`).
- [x] Add the database copy job (`copy_app_data`) and the `DatabaseCopyTracker` on `app.state`.
- [x] Delete `infrastructure/history/sqlite_store.py` and `schema.sql`, and remove `load_dataset` from `infrastructure/datasets.py`.

### 4. Vector store adapters ([spec](06-implementation/04-vector-store-adapters/spec.md))
- [x] Extract the shared chunk ⇄ record helpers to `infrastructure/stores/chunk_records.py`, and make Chroma use them.
- [x] Add `close()` to the `VectorStore` Protocol and to Chroma.
- [x] Implement `QdrantVectorStore`, with a catalog collection.
- [x] Implement `PgvectorVectorStore`, with a catalog table and a single chunks table.
- [x] Implement `WeaviateVectorStore`, with a catalog collection and the `Rag_` name prefix.
- [x] Implement `PineconeVectorStore`, with one index per embedding dimension, namespace = collection, and a catalog index.

### 5. Optional graph ([spec](06-implementation/05-optional-graph/spec.md))
- [x] Make `StrategyDeps.graph_store` and `graph_retriever` optional, and add `RAGStrategy.requires_graph`.
- [x] Add `StrategyUnavailableError`, gate `build_strategy`, and add the `ensure_strategies_available` helper.
- [x] Add `available` and `unavailable_reason` to `StrategyParameterCatalog`, and pass `graph_enabled` to `describe_strategy_parameters`.
- [x] Agentic: drop `follow_links` and use the no-graph prompt when there is no graph.
- [x] Ingestion pipeline: skip graph steps when `None`, and delete the graph before the vector collection on rebuild.
- [x] Bootstrap: skip the graph prune when `None`.
- [x] Health: add `database`, make `graph_store: bool | None`, and update the status rule.

### 6. Composition, config & lifecycle ([spec](06-implementation/06-composition-and-lifecycle/spec.md))
- [x] `config.py`: remove the Neo4j fields and add the three `*_connection_id` settings.
- [x] `composition.py`: add `get_infrastructure_connection_service`, `get_infrastructure_resolver` and `get_infrastructure_factory`. Make the store getters resolved, and add an infra key to the keyed caches.
- [x] Lifespan: rotate infra secrets, seed datasets, store the reindex lock and copy tracker on `app.state`, and call `factory.close_all()` on shutdown.
- [x] Add `application/infrastructure/switching.py`: `reindex_knowledge_bases` (serialized) and the database-activation hook (seed + optional copy).
- [x] Wire `/evaluations` to `app_database.datasets`.
- [x] Add the dependencies with `uv add`, update `.env.example`, and update `docker-compose.yml` (remove `rag-data`; add profiles for qdrant, weaviate, postgres-pgvector and mongodb).

### 7. Infrastructure API ([spec](06-implementation/07-infrastructure-api/spec.md))
- [x] Add `api/infrastructure/router.py`, `schemas.py` and `dependencies.py` (`infrastructure_errors_to_http`).
- [x] Add `ensure_strategies_available_or_http` to `api/dependencies.py`, and call it from `/rag/execute`, `/rag/batch` and `/evaluations`.
- [x] Pass `graph_enabled` into `/rag/strategies/parameters`.
- [x] Mount the router in `main.py`.

### 8. Frontend ([spec](06-implementation/08-frontend/spec.md))
- [x] Add `src/lib/infrastructure/schemas.ts` (wire contract) and the API functions in `src/lib/api.ts`.
- [x] Add the `src/hooks/useInfrastructure.ts` hook (union state, polling while unverified).
- [x] Replace the `InfrastructureSection` placeholder with three per-kind blocks and a connections list. Add `InfrastructureConnectionCard`, `InfrastructureConnectionForm` and `DatabaseSwitchDialog`.
- [x] Drive the strategy checkboxes and command palette from catalog availability, and filter unavailable strategies from batch requests.
- [x] Health: update the `getHealth` validation and the `useBackendConnection` text (database, disabled graph).
- [x] `App.tsx`: instantiate `useInfrastructure()` and fill the infrastructure `SideNote`.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep**: launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish**: launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.

## Task Order

```
 1 catalog & storage ──► 2 service/resolver/factory ──┬──► 6 composition & lifecycle ──► 7 API ──► 8 frontend
                                                      │            ▲   ▲
 3 app database  ─────────────────────────────────────┘            │   │
 4 vector adapters ────────────────────────────────────────────────┘   │
 5 optional graph (independent; can start first) ──────────────────────┘
```

Modules 3, 4 and 5 can run in parallel once module 1 exists. Modules 3 and 4 only need the `InfrastructureCredentials` shape from module 1.

## Implementation Notes (deviations from the plan)

- **Reindex lock is an `asyncio.Lock`**, not a `threading.Lock`: `bootstrap_knowledge_bases` is async, and a thread lock held across `await`s would block the event loop when a second switch arrives. Startup bootstrap takes the same lock.
- **`DatabaseCopyTracker` lives in `application/infrastructure/registry.py`** (mirrors `application/providers/registry.py`), not in `app_data.py`. It gained `ensure_idle()` so a database switch while a copy runs is rejected with 409 *before* defaults change.
- **`apply_infrastructure_defaults` (switching.py)** owns the PUT orchestration; the route only maps errors. `update_defaults` returns `list[ActiveConnectionChange]` (a DTO) instead of raw tuples.
- **Chroma `port` is optional** in the catalog (defaults to 8010 in the factory), so `CHROMA_HOST` alone activates `env:chroma`.
- **Numeric settings (`port`, `grpc_port`) are validated at the boundary**; URL fields reuse `validate_api_base` and are re-raised as `InvalidInfrastructureConfigurationError`.
- **`InfrastructureKindMismatchError`** (422) added for activating a connection under the wrong kind; **`MissingInfrastructureConnectionError`** (503) guards the typed `resolve_required`.
- **`infrastructure_default_broken` is logged once per (kind, id)**, not on every request.
- **`DATASET_ID_PATTERN` was removed**: datasets now come from the store, so the path-traversal guard it backed no longer exists.
- **Weaviate batch failures raise `VectorStoreWriteError`** (new `infrastructure/stores/errors.py`).
- **Health** uses three small reachability dependencies that respect `dependency_overrides`.
- **Qdrant compose image is `v1.19.0`** to match `qdrant-client` 1.19 (1.16 triggers the client's incompatibility warning). Weaviate `1.33.0`, `pgvector/pgvector:pg17`, `mongo:8`.
- **Jobs keep the history object captured at submit time**, so a database switch mid-job writes that job's history to the previous database (the plan's risk table assumed save-time resolution).
- **Frontend:** `CredentialInput` takes plain values (`settingValue`, `secretValue`, `secretHint`, `isCleared`) so both forms can use it. The parameter catalog reloads when the active graph changes, so strategy availability stays current. `.palette-item:disabled` styling added (mirrors `.check-row:has(input:disabled)`).

## Quality Gate Outcome

Fixed from the bug sweep: Weaviate deletes by object id with `FIELD` tokenization on `chunk_id`/`concept_path`; activating a graph store (including the auto-activated first UI connection) triggers a reindex; Pinecone never drops known dimensions from its catalog; `PUT /defaults` is serialized; dataset seeding upserts changed files and skips invalid ones; config and revision errors from resolved stores surface as 503; Qdrant/Weaviate clients close if catalog setup fails; the database-copy error is a short first line; renaming a UI connection no longer re-sends its settings.

Open follow-ups (not done):
- Cache build failures in `InfrastructureFactory` for a few seconds, so an unreachable store doesn't stall every request.
- Use lightweight probes for connection tests. Today a test builds the full client, which can create catalogs, CREATE EXTENSION, or a Pinecone index.
- Keep kind defaults and revisions in memory; today each request runs several SQLite reads.
- Return `[]` from Qdrant/Weaviate `query`/`get_all` when the chunk collection is missing.
- Batch the database copy; it currently writes one row per transaction.
- Extend frontend polling past 30s for slow probes.
- Reject or redact URL userinfo in env-discovered URL settings.
- Pinecone is unverified against a live account (no API key available).
