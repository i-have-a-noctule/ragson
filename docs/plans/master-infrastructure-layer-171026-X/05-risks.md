# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Pinecone fits the contract poorly.** `get_all` (used by BM25 and by the ingestion hash diff) has to call `list` and then `fetch` in batches of 100, so it is slow and billed per call. | high | Accept for now. Batch with page size 100 and document it in the type's `display_name` hint ("slow for hybrid/BM25"). Revisit with a sparse-vector BM25 if it is ever used seriously. |
| **Pinecone's catalog index costs an index slot**, and the free tier allows 5. | med | One catalog index plus one index per embedding dimension. The connection test reports the quota error text. |
| **pgvector without an ANN index** scans the whole table on query. | med | Fine at this app's scale (thousands of chunks). Revisit with a per-dimension partial HNSW index when collections exceed ~100k chunks. |
| **Weaviate/Qdrant catalog drift**: a catalog entry can exist without its collection, or the reverse. | med | `collection_info` returns `None` if the catalog entry is missing. `delete_collection` deletes both and ignores not-found errors. `list_collections` reads from the catalog. |
| **Cosine vs L2 scores**: Chroma uses L2 today and the new adapters use cosine, so absolute `score` values are not comparable across backends. | low | Ranking within one store is what matters. New adapters create cosine collections. Chroma is unchanged. |
| **Retired clients are only closed at shutdown**, so a long session with many config edits keeps sockets open. | low | Bounded by the number of edits. Closed in the lifespan shutdown via `factory.close_all()`. |
| **Hot swap during in-flight work**: a batch keeps using the old store while a reindex writes to the new one. | med | Intended. Jobs captured their deps at submit time. Results land in history through `get_app_database()`, resolved at save time. If a database switch happens mid-job, that job's history goes to the new database. |
| **Concurrent reindex/copy**: two quick switches could start two jobs. | med | A `threading.Lock` in `app.state` serializes reindexes. The copy tracker rejects a new copy while one is `running` (409). |
| **Existing `data/rag.sqlite3` compatibility** with the new SQLAlchemy table definition. | med | The table definition mirrors `schema.sql` exactly, and `create_all` is no-op on existing tables. |
| **Removing the Neo4j defaults** turns the graph off for anyone relying on implicit defaults without `NEO4J_URI` in `.env`. | low | The current `.env.example` sets `NEO4J_URI` and `NEO4J_PASSWORD`. Startup logs `graph_store_disabled` once. |
| **Tests break**: `SQLiteExecutionHistory`, `FakeGraphStore` wiring and the health JSON assertions in `tests/` reference the removed or changed APIs. | high | Out of scope for this plan by preference, but the implementer must update the imports and fixtures in `tests/conftest.py`, `test_history.py`, `test_api_e2e.py`, `test_tracing_e2e.py` and `test_bootstrap.py` so the suite still runs. |
| **Client library API drift** (weaviate v4, pinecone v5+, qdrant-client). | med | Use the latest versions at implementation time and check the method names in their docs before coding each adapter. |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Env-name collision with Langfuse** (`DATABASE_URL`, `POSTGRES_*` in the same `.env`). | high | The new names are `POSTGRES_DATABASE_URL`, `MONGODB_DATABASE_URL` and `PGVECTOR_DATABASE_URL`. Never read `DATABASE_URL`. |
| **App Postgres port clash** with the Langfuse Postgres on 5432. | med | The compose `postgres-app` service (image `pgvector/pgvector:pg17`) publishes `5433`. |
| **Frontend health validation** rejects a backend whose `graph_store` is `null`. | high | Update the `getHealth` guard in the same change. The frontend and backend are deployed together locally. |
| **Admin token proxy**: every infra write goes through the existing dev proxy token. | low | Same as providers. Writes return 503 without `ADMIN_API_TOKEN`, and the UI shows the read-only reason. |
| **The `local_models` marker dir is derived from the providers DB path.** It is unaffected because the control plane stays in SQLite. | low | No change. |

## Edge Cases Identified

- **Active connection deleted**: rejected with 409, "connection is active for {kind}; activate another first".
- **Active connection edited** (new credentials): the revision changes, the next request resolves a new key, and the factory evicts the old client. A vector-store credential edit does **not** trigger a reindex, because it is the same store. A URL change to a different server does not either; the user can run ingest manually.
- **Active env connection disappears after a restart** (env var removed) while the UI default still points to it: the resolver logs `infrastructure_default_broken` and falls back. For the graph, the fallback is `None`, which disables it.
- **Locked UI connection** (master key rotated away): it cannot be activated (409). If it is already active, the resolver treats it as broken and falls back.
- **No secrets cipher** (`PROVIDER_SECRETS_MASTER_KEYS` unset): UI connections that need secrets cannot be created. Same 409 message as providers.
- **First graph connection created in the UI**: it is auto-activated, so graph strategies become available immediately.
- **Reset with `active: {graph_store: null}`** when `env:neo4j` exists: falls back to env, so the graph stays on. Disabling the graph completely requires removing the env vars, which is a documented limitation.
- **Database switch while a copy is running**: 409.
- **Copying into a database that already has data**: upsert by primary key, so it is idempotent.
- **Vector store switch with no embedding provider configured**: the reindex skips with a warning, using the same `BOOTSTRAP_SKIPPING_ERRORS` as startup.
- **Custom chunking indexes** (non-default `index_id`) are not re-ingested on a vector store switch. The user rebuilds them from Chunking.
- **`knowledge_graph` submitted while the graph is disabled**: 409 before the job is created, not per-run failures.
- **Agentic run on a graph switched off mid-flight**: the deps were captured at submit time, so the run keeps its old toolset.
- **Weaviate collection names**: must match `^[A-Z][_0-9A-Za-z]*$`, so they are mapped to `Rag_<name>`, which is reversible because names are `[a-z0-9_]`.
- **Pinecone collections with different embedding dimensions** go to different indexes (`{prefix}-{dims}`), found through the catalog's `dimensions` field.
