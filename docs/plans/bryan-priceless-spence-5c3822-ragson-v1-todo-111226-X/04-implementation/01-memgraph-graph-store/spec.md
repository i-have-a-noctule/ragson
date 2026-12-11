# Memgraph graph store (CER-118)

| | |
|---|---|
| **What changes** | Memgraph is a new graph store type and the default graph store of Docker. Neo4j stays as an option. |
| **Who notices** | The operator: `make infra-up` starts a lighter graph store. The Storage screen shows Memgraph. |
| **Files** | 3 new · 10 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `docker-compose.yml` always starts `neo4j:5.26-community` (about 700 MB). `GraphStoreName` has only `NEO4J`.

**Proposed.** Compose starts Memgraph on the same Bolt port. Neo4j is a connection type that the user can add.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/integrations/memgraph/__init__.py` | `NEW` | `+0` | The package. |
| `packages/rag-sdk/src/rag_sdk/integrations/memgraph/graph_store.py` | `NEW` | `+42` | `MemgraphGraphStore(Neo4jGraphStore)`. |
| `packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py` | `EDIT` | `+9 −5` | Make the index query and the auth overridable. |
| `packages/rag-sdk/src/rag_sdk/graph_stores/schemas.py` | `EDIT` | `~+1` | Add `GraphStoreName.MEMGRAPH`. |
| `packages/rag-sdk/src/rag_sdk/strategies/catalog.py` | `EDIT` | `~+1 −1` | The unavailable reason names "a graph store connection". |
| `packages/rag-sdk/pyproject.toml` | `EDIT` | `~+2` | Extra `memgraph` (the `neo4j` driver), added to `all`. |
| `apps/server/src/rag_server/infrastructure/catalogs/schemas.py` | `EDIT` | `~+1` | Add `InfrastructureType.MEMGRAPH`. |
| `apps/server/src/rag_server/infrastructure/catalogs/infrastructure_catalog.py` | `EDIT` | `~+30` | The Memgraph spec. |
| `apps/server/src/rag_server/application/infrastructure/factory.py` | `EDIT` | `~+12` | A `MEMGRAPH` case in `_build_graph_store`. |
| `docker-compose.yml` | `EDIT` | `+22 −27` | Service `memgraph`; `neo4j` and its volume go. |
| `.env.example` | `EDIT` | `~+6 −5` | `GRAPH_STORE_CONNECTION_ID=env:memgraph`; Neo4j block commented. |
| `apps/web-frontend-ui/src/features/infrastructure/model/storage-logos.ts` | `EDIT` | `~+1` | `memgraph: color("memgraph")`. |
| `apps/web-frontend-ui/public/logos/memgraph.svg` | `NEW` | `+1` | The official Memgraph mark. |

## Steps

### Unit 1 — `feat(graph-stores): add the memgraph graph store`

- [ ] **1. Open the Neo4j adapter for subclasses.** Move the index DDL to a class variable `concept_index_query`. Pass `auth=None` when the password is empty.
    - *Done when* the Neo4j tests pass with no change.
- [ ] **2. Add `MemgraphGraphStore`.** Set `name = GraphStoreName.MEMGRAPH`. Override `concept_index_query` and `_server_version`.
    - *Done when* `uv run lint-imports` passes and a fake-driver test reads a version.
- [ ] **3. Add the extra.** Run `uv add --package rag-sdk --optional memgraph "neo4j>=5.26.0"`. Add `memgraph` to the `all` extra.
    - *Done when* `uv sync` passes.

> [!WARNING]
> Check the Memgraph index syntax on the pinned image. Memgraph rejects `IF NOT EXISTS` and a named index. A composite index needs Memgraph 2.16 or later.

### Unit 2 — `feat(infrastructure): wire memgraph as the default graph store`

- [ ] **4. Add the catalog type.** Fields: `uri` (required, `MEMGRAPH_URI`), `user` and `password` (optional). Activation is `MEMGRAPH_URI` alone. Set `server_product="Memgraph"` and `minimum_server_version="2.16"`.
    - *Done when* `GET /infrastructure/catalog` lists Memgraph under `graph_store`.
- [ ] **5. Build the client.** Add a `MEMGRAPH` case to `_build_graph_store` with a lazy import.
    - *Done when* a Memgraph connection test returns its version.
- [ ] **6. Change compose and env.** Replace the `neo4j` service with `memgraph`. Point `server` at `bolt://memgraph:7687`. Set `GRAPH_STORE_CONNECTION_ID=env:memgraph` in `.env.example`.
    - *Done when* `make infra-up` starts Memgraph healthy and a knowledge graph contender runs.
- [ ] **7. Add the logo.** Copy the official SVG to `public/logos/memgraph.svg` and map it in `storage-logos.ts`. Run `pnpm generate:api`.
    - *Done when* the Storage screen shows the Memgraph logo.

> [!WARNING]
> Verify the healthcheck command in the pinned image. If `mgconsole` is not in the image, use a TCP check on port 7687.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py
+++ b/packages/rag-sdk/src/rag_sdk/integrations/neo4j/graph_store.py
@@ -92,4 +92,5 @@ class Neo4jGraphStore(GraphStore):
 class Neo4jGraphStore(GraphStore):
     name = GraphStoreName.NEO4J
     vendor_errors = (Neo4jError, DriverError)
+    concept_index_query: ClassVar[str] = CONCEPT_INDEX_QUERY
 
@@ -105,3 +106,7 @@ class Neo4jGraphStore(GraphStore):
-        self._driver = GraphDatabase.driver(uri, auth=(user, password))
+        self._driver = GraphDatabase.driver(uri, auth=_auth_of(user, password))
@@ -240,3 +245,3 @@ def _create_concept_index_once(self) -> None:
-            session.run(CONCEPT_INDEX_QUERY)
+            session.run(self.concept_index_query)
```

### `packages/rag-sdk/src/rag_sdk/integrations/memgraph/graph_store.py` (new)

```python
MEMGRAPH_CONCEPT_INDEX_QUERY = "CREATE INDEX ON :Concept(knowledge_base_id, path)"
SHOW_VERSION_QUERY = "SHOW VERSION"


class MemgraphGraphStore(Neo4jGraphStore):
    name = GraphStoreName.MEMGRAPH
    concept_index_query: ClassVar[str] = MEMGRAPH_CONCEPT_INDEX_QUERY

    @override
    def _server_version(self) -> str:
        with self._driver.session() as session:
            return str(session.run(SHOW_VERSION_QUERY).single(strict=True)[0])
```

> [!DECISION]
> Memgraph subclasses the Neo4j adapter. The Cypher queries are plain MERGE, UNWIND and DETACH DELETE, and Memgraph accepts them over Bolt.

### `docker-compose.yml`

```diff
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -8,22 +8,17 @@ services:
-  # The default graph store, for the knowledge graph architecture and agentic link following.
-  neo4j:
-    image: neo4j:5.26-community
-    container_name: rag-neo4j
-    environment:
-      NEO4J_AUTH: neo4j/${NEO4J_PASSWORD:-ragpassword123}
-      ...
+  # The default graph store, for the knowledge graph architecture and agentic link following.
+  memgraph:
+    image: memgraph/memgraph:3.2.0
+    container_name: rag-memgraph
+    command: ["--memory-limit=512", "--log-level=WARNING"]
+    ports:
+      - "127.0.0.1:7687:7687"
+    volumes:
+      - memgraph_data:/var/lib/memgraph
+    healthcheck:
+      test: ["CMD-SHELL", "echo 'RETURN 1;' | mgconsole || exit 1"]
+      interval: 10s
+      timeout: 5s
+      retries: 10
@@ -121,2 +116,1 @@ server:
-      NEO4J_URI: bolt://neo4j:7687
-      NEO4J_PASSWORD: ${NEO4J_PASSWORD:-ragpassword123}
+      MEMGRAPH_URI: bolt://memgraph:7687
@@ -134,2 +128,2 @@ server:
-      neo4j:
+      memgraph:
         condition: service_healthy
```
