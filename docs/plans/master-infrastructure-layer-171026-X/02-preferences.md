# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral (snippets are orientative; implementer decides final code)

## 💬 Q&A and Rationale

### 🏷️ Scope of backends

**Q:** Which vector databases besides Chroma (kept as default)?
**A:** Qdrant, pgvector (Postgres), Weaviate, Pinecone.
**Decision:** Implement 4 new `VectorStore` adapters. Pinecone included despite poor fit for full scans (BM25, ingestion hash diff) — implemented with `list` + `fetch` pagination and flagged as slowest backend.
**Rejected:** Milvus/Elasticsearch — not requested.

**Q:** Graph databases?
**A:** (Not asked — request names Neo4j only.)
**Decision:** Neo4j is the only `GraphStore` type. The type catalog is extensible.

### 🏷️ Selection model

**Q:** How is the active infrastructure selected?
**A:** Global per kind.
**Decision:** Exactly one active connection per `InfrastructureKind` (`vector_store`, `database`, `graph_store`). Precedence mirrors provider role defaults: UI-stored default → ENV `*_CONNECTION_ID` → fallback (`builtin:chroma`, `builtin:sqlite`, discovered `env:neo4j`, else none). No per-request override.
**Rejected:** Per-run override / per-knowledge-base binding — KB ingestion state would fork per store.

**Q:** Where do connection configs live?
**A:** Local SQLite control plane.
**Decision:** Infrastructure connections, their status and active-kind defaults live in `data/providers.sqlite3` (same file and raw `sqlite3` style as provider connections). Provider connections stay there too. The selectable app database holds only app data (execution history + evaluation datasets).
**Rejected:** Storing configs inside the selected DB — chicken-and-egg, would force DB choice to ENV only.

### 🏷️ App data

**Q:** Evaluation datasets?
**A:** Move to DB, seed from files.
**Decision:** New `EvaluationDatasetStore` port; JSON files in `evaluation_datasets/` are imported on startup and on database activation when the `dataset_id` is missing. `/evaluations` reads from the store. No upload/CRUD UI.
**Rejected:** CRUD API/UI — scope creep; keeping files — user explicitly listed datasets.

**Q:** When the active app database changes?
**A:** Copy data on switch only if the user wants; otherwise start fresh.
**Decision:** `PUT /infrastructure/defaults` accepts `copy_database_data: bool = false`. When true and the database connection changes, a background job copies executions + datasets from the previous database into the new one (upsert, idempotent). UI asks via a confirm dialog with a checkbox. Without copy, the new DB starts empty (datasets re-seeded from files); the old DB is untouched.
**Rejected:** Always migrate / never migrate.

**Q:** SQL persistence implementation?
**A:** SQLAlchemy Core.
**Decision:** One SQLAlchemy Core implementation per store for SQLite + PostgreSQL (psycopg 3 driver), pymongo for MongoDB. All sync, matching current stores. Existing `data/rag.sqlite3` keeps working (same table/columns).
**Rejected:** Raw drivers per backend — 3× duplication.

### 🏷️ Vector store switch

**Q:** When the active vector store changes?
**A:** Auto re-ingest in background.
**Decision:** After a vector-store activation change, run `bootstrap_knowledge_bases` against the new store with the default embedding in a background task (serialized by a lock). Custom chunking indexes are not migrated (user rebuilds them).
**Rejected:** Manual re-ingest.

### 🏷️ Graph

**Q:** Behavior with no Neo4j configured?
**A:** Show disabled with reason.
**Decision:** `knowledge_graph` stays in catalog with `available=false` and `unavailable_reason`; frontend greys out the checkbox with the reason; backend rejects it with 409 in `/rag/execute`, `/rag/batch`, `/evaluations`. `agentic` drops `follow_links` and uses a prompt variant without graph wording.
**Rejected:** Hiding entirely.

**Q:** Neo4j activation?
**A:** Opt-in: remove defaults.
**Decision:** Delete `neo4j_uri/neo4j_user/neo4j_password` from `Settings`. Neo4j becomes an `env:neo4j` connection activated by `NEO4J_URI` (+ `NEO4J_USER`, `NEO4J_PASSWORD`) or a UI connection.
**Rejected:** `NEO4J_ENABLED` flag.

### 🏷️ Runtime

**Q:** Do UI changes apply without restart?
**A:** Hot swap.
**Decision:** Revision-keyed client cache (`InfrastructureKey(connection_id, revision)`) + change listener eviction, mirroring `ProviderFactory`. Evicted clients are retired (not closed immediately, so in-flight jobs finish) and closed at shutdown.
**Rejected:** Restart required.

### 🏷️ Agent-decided (not asked)

- **UI language:** English, like every existing UI string (sidebar already says "Infrastructure").
- **Reuse of provider primitives:** `CredentialFieldSpec`, `CredentialFieldKind`, `ConnectionSource`, `ConnectionState`, `SecretCipher`, `secret_hint`, `redact_secrets`, `require_admin_token`, `InputRedactingRoute` are imported from the providers packages, not duplicated or moved.
- **Deleting the active connection** of a kind is rejected with 409 (activate another first) to avoid implicit switches/reindexes.
- **Auto-activation:** creating the first UI connection of a kind that has no active connection (in practice: graph) activates it.
- **ENV var names** avoid the Langfuse-owned `DATABASE_URL`/`POSTGRES_*`: `POSTGRES_DATABASE_URL`, `MONGODB_DATABASE_URL`, `PGVECTOR_DATABASE_URL`, etc.
- **All client libs are regular dependencies** with lazy imports inside adapters.
