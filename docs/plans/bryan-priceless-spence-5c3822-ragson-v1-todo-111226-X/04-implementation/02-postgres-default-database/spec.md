# PostgreSQL as the default app database (CER-118)

| | |
|---|---|
| **What changes** | Docker starts PostgreSQL and the server uses it as the app database. Without Docker, SQLite stays the fallback. |
| **Who notices** | The operator: experiments and testsets go to PostgreSQL from the first boot. |
| **Files** | 0 new · 3 edited · 0 deleted |
| **Depends on** | [Memgraph graph store](../01-memgraph-graph-store/spec.md) (same compose and env blocks) |

## Today → Proposed

**Today.** `postgres-app` sits behind the `postgres` profile, and no script turns that profile on. The app database falls back to `builtin:sqlite`.

**Proposed.** `postgres-app` always starts. `.env.example` and the `server` service select `env:postgres`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `docker-compose.yml` | `EDIT` | `+6 −2` | No profile on `postgres-app`; the server gets the URL, the default and `depends_on`. |
| `.env.example` | `EDIT` | `~+3 −3` | `POSTGRES_DATABASE_URL` on, `DATABASE_CONNECTION_ID=env:postgres`. |
| `apps/server/src/rag_server/application/infrastructure/service.py` | `EDIT` | `~+2 −1` | The comment on `BUILTIN_FALLBACKS` names SQLite as the no-Docker fallback. |

## Steps

### Unit 3 — `feat(infrastructure): make postgresql the default app database`

- [ ] **1. Start `postgres-app` by default.** Remove `profiles: ["postgres"]`. Keep port `5433` on the host.
    - *Done when* `make infra-up` starts `rag-postgres-app` healthy.
- [ ] **2. Point the server at it.** Add `POSTGRES_DATABASE_URL` with host `postgres-app:5432` and `DATABASE_CONNECTION_ID: env:postgres`. Add `depends_on: postgres-app: service_healthy`.
    - *Done when* `make up` shows "PostgreSQL" as the active app database on Storage.
- [ ] **3. Update `.env.example`.** Turn on `POSTGRES_DATABASE_URL=postgresql://rag:ragpassword123@localhost:5433/rag` and `DATABASE_CONNECTION_ID=env:postgres`.
    - *Done when* `make dev` after `make infra-up` creates the tables in PostgreSQL.

> [!WARNING]
> Remove the old volumes and `data/*.sqlite3` once before this boot. The user chose a fresh start, so no code copies data.

> [!NOTE]
> pgvector uses the same container. The vector store stays Qdrant.

## Changes

> [!NOTE]
> Snippets are orientative.

### `docker-compose.yml`

```diff
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -84,6 +84,5 @@ services:
-  # Optional stores, started on demand: docker compose --profile <name> up -d
-  # App database and pgvector store on port 5433.
+  # The default app database, and the pgvector store, on port 5433.
   postgres-app:
     image: pgvector/pgvector:pg17
     container_name: rag-postgres-app
-    profiles: ["postgres"]
@@ -116,6 +115,8 @@ server:
       MEMGRAPH_URI: bolt://memgraph:7687
+      POSTGRES_DATABASE_URL: postgresql://rag:ragpassword123@postgres-app:5432/rag
+      DATABASE_CONNECTION_ID: env:postgres
@@ -128,4 +129,6 @@ server:
       memgraph:
         condition: service_healthy
+      postgres-app:
+        condition: service_healthy
```

> [!DECISION]
> `BUILTIN_FALLBACKS` keeps `builtin:sqlite`. `make dev` without Docker still boots.
