# Lexical store infrastructure kind

| | |
|---|---|
| **What changes** | The server knows a fourth kind, `lexical_store`, with one type, `sqlite_fts5`, and a built-in connection. |
| **Who notices** | Operators: `/health` reports the lexical store, and `/infrastructure/defaults` lists it. |
| **Files** | 0 new · 11 edited · 0 deleted |
| **Depends on** | [SQLite FTS5 lexical store](../02-sqlite-fts5-store/spec.md) |

## Today → Proposed

**Today.** The server has three kinds: vector store, database and graph store.

**Proposed.** `LEXICAL_STORE` resolves like the vector store: always present, with `builtin:sqlite_fts5` as the fallback. A switch of the lexical store starts the background re-index.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/catalogs/schemas.py` | `EDIT` | `+2` | `InfrastructureType.SQLITE_FTS5` and `InfrastructureKind.LEXICAL_STORE`. |
| `apps/server/src/rag_server/infrastructure/catalogs/infrastructure_catalog.py` | `EDIT` | `~+20` | The `sqlite_fts5` spec: one `path` field, minimum version 3.27. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+2` | `lexical_store_connection_id` and `lexical_store_path`. |
| `apps/server/src/rag_server/application/infrastructure/factory.py` | `EDIT` | `+17` | `_build_lexical_store`, a client cache, the `lexical_store` accessor and the match cases. |
| `apps/server/src/rag_server/application/infrastructure/service.py` | `EDIT` | `~+3` | `SQLITE_FTS5_CONNECTION_ID`, the fallback and the environment setting. |
| `apps/server/src/rag_server/application/infrastructure/schemas.py` | `EDIT` | `+2 −1` | `ResolvedInfrastructureKey.lexical_store` and `InfrastructureChange.reindex_started`. |
| `apps/server/src/rag_server/application/infrastructure/resolution.py` | `EDIT` | `+1` | `resolve_strategy_key` resolves the lexical store. |
| `apps/server/src/rag_server/application/infrastructure/switching.py` | `EDIT` | `~+3 −3` | `LEXICAL_STORE` joins `REINDEXING_KINDS`; the log and field use `reindex_started`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+12` | The built-in connection and `get_lexical_store()`. |
| `apps/server/src/rag_server/api/health.py` | `EDIT` | `~+12 −1` | `lexical_store_reachable` joins `is_healthy`. |
| `apps/server/src/rag_server/api/schemas.py` | `EDIT` | `~+1` | `HealthStatus.lexical_store: bool`. |

## Steps

### Unit 1 — `feat(infrastructure): add the lexical store kind`

- [x] **1. Add the enum members and the catalog spec.** Use `user_creatable=True`, no environment activation and `server_product="SQLite FTS5"`.
    - *Done when* `GET /infrastructure/types` lists `sqlite_fts5` with kind `lexical_store`.
- [x] **2. Add the settings.** `lexical_store_connection_id: str | None = None` and `lexical_store_path: Path = Path("./data/lexical.sqlite3")`.
    - *Done when* the server starts with no `.env` change.
- [x] **3. Build the client in the factory.** Add `_build_lexical_store`, `self._lexical_stores` and `lexical_store(key)`. Add the case to `build_client`, `evict_connection` and `close_all`.
    - *Done when* `pyright` passes on `build_client` with its `assert_never`.
- [x] **4. Resolve the kind.** Add the built-in connection, the fallback, the environment setting and `ResolvedInfrastructureKey.lexical_store`.
    - *Done when* `GET /infrastructure/defaults` shows `lexical_store: builtin:sqlite_fts5` with source `fallback`.
- [x] **5. Re-index on a switch.** Add the kind to `REINDEXING_KINDS`. Rename `vector_store_reindex_started` to `reindex_started`.
    - *Done when* `PUT /infrastructure/defaults` with a new lexical connection returns `reindex_started: true`.
- [x] **6. Report health.** Add `lexical_store_reachable` and the `HealthStatus.lexical_store` field.
    - *Done when* `GET /health` returns `"lexical_store": true`.

> [!WARNING]
> Do not push after this unit alone. The enum change makes the pre-push contract check regenerate `schema.gen.ts`, and module 04 adapts the frontend to it.

> [!WARNING]
> Pass the store as `bool` in `HealthStatus`, not `bool | None`. The kind always has a connection, so `None` never happens.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/server/src/rag_server/infrastructure/catalogs/schemas.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/catalogs/schemas.py
+++ b/apps/server/src/rag_server/infrastructure/catalogs/schemas.py
@@ -55,10 +55,12 @@ class InfrastructureType(StrEnum):
     SQLITE = "sqlite"
     POSTGRES = "postgres"
     MONGODB = "mongodb"
     NEO4J = "neo4j"
+    SQLITE_FTS5 = "sqlite_fts5"
 
 
 class InfrastructureKind(StrEnum):
     VECTOR_STORE = "vector_store"
     DATABASE = "database"
     GRAPH_STORE = "graph_store"
+    LEXICAL_STORE = "lexical_store"
```

### `apps/server/src/rag_server/application/infrastructure/factory.py`

```diff
--- a/apps/server/src/rag_server/application/infrastructure/factory.py
+++ b/apps/server/src/rag_server/application/infrastructure/factory.py
@@ -248,6 +248,9 @@ class InfrastructureFactory:
         self._graph_stores: ClientCache[ConnectionKey, GraphStore] = ClientCache(
             maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, retire=close_quietly
         )
+        self._lexical_stores: ClientCache[ConnectionKey, LexicalStore] = ClientCache(
+            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, retire=close_quietly
+        )
@@ -276,6 +279,14 @@ class InfrastructureFactory:
             partial(self._resolved_client, key, InfrastructureKind.GRAPH_STORE, _build_graph_store),
         )
 
+    def lexical_store(self, key: ConnectionKey) -> LexicalStore:
+        return self._lexical_stores.get_or_build(
+            key,
+            partial(
+                self._resolved_client, key, InfrastructureKind.LEXICAL_STORE, _build_lexical_store
+            ),
+        )
+
     def build_client(self, credentials: InfrastructureCredentials) -> ManagedClient:
@@ -285,6 +296,8 @@ class InfrastructureFactory:
             case InfrastructureKind.GRAPH_STORE:
                 return self._connected(credentials, _build_graph_store, tracing=None)
+            case InfrastructureKind.LEXICAL_STORE:
+                return self._connected(credentials, _build_lexical_store, tracing=None)
             case _:
                 assert_never(kind)
```

> [!DECISION]
> `_build_lexical_store` imports `SqliteFts5LexicalStore` inside the function, like `_build_graph_store`. It reads `path` with `_required_value` and raises `_unsupported_kind` for any other type.

### `apps/server/src/rag_server/application/infrastructure/resolution.py`

```diff
--- a/apps/server/src/rag_server/application/infrastructure/resolution.py
+++ b/apps/server/src/rag_server/application/infrastructure/resolution.py
@@ -28,5 +28,6 @@ class InfrastructureResolver:
     def resolve_strategy_key(self) -> ResolvedInfrastructureKey:
         return ResolvedInfrastructureKey(
             vector_store=self.resolve_required(InfrastructureKind.VECTOR_STORE),
             graph_store=self.resolve(InfrastructureKind.GRAPH_STORE),
+            lexical_store=self.resolve_required(InfrastructureKind.LEXICAL_STORE),
         )
```

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -270,7 +270,13 @@ def builtin_infrastructure_connections(settings: Settings) -> tuple[DiscoveredConnection, ...]:
             display_name="SQLite (default)",
             settings={"path": str(settings.history_database_path)},
         ),
+        builtin_connection(
+            name=InfrastructureType.SQLITE_FTS5.value,
+            connection_type=InfrastructureType.SQLITE_FTS5.value,
+            display_name="SQLite FTS5 (default)",
+            settings={"path": str(settings.lexical_store_path)},
+        ),
     )
@@ -318,3 +324,9 @@ def get_graph_store() -> GraphStore | None:
     return get_infrastructure_factory().graph_store(graph_store_key)
+
+
+def get_lexical_store() -> LexicalStore:
+    lexical_store_key = get_infrastructure_resolver().resolve_required(
+        InfrastructureKind.LEXICAL_STORE
+    )
+    return get_infrastructure_factory().lexical_store(lexical_store_key)
```

### `apps/server/src/rag_server/application/infrastructure/service.py`

```diff
@@ -50,6 +50,8 @@
 CHROMA_CONNECTION_ID = builtin_connection_id(InfrastructureType.CHROMA.value)
 SQLITE_CONNECTION_ID = builtin_connection_id(InfrastructureType.SQLITE.value)
+SQLITE_FTS5_CONNECTION_ID = builtin_connection_id(InfrastructureType.SQLITE_FTS5.value)
 BUILTIN_FALLBACKS: dict[InfrastructureKind, str] = {
     InfrastructureKind.VECTOR_STORE: CHROMA_CONNECTION_ID,
     InfrastructureKind.DATABASE: SQLITE_CONNECTION_ID,
+    InfrastructureKind.LEXICAL_STORE: SQLITE_FTS5_CONNECTION_ID,
 }
```

> [!WARNING]
> Add the kind to `_environment_default_setting` in the same edit. That dict has no default, so a missing kind raises `KeyError` on every default lookup.

## Contracts

```python
@dataclass(frozen=True)
class ResolvedInfrastructureKey:
    vector_store: ConnectionKey
    graph_store: ConnectionKey | None
    lexical_store: ConnectionKey

class InfrastructureChange(FrozenModel):  # field renamed
    defaults: InfrastructureDefaultsView
    reindex_started: bool
    database_copy_started: bool

class HealthStatus(FrozenModel):
    status: Literal["ok", "degraded"]
    vector_store: bool
    database: bool
    graph_store: bool | None
    lexical_store: bool
    knowledge_bases: KnowledgeBaseSyncState

def get_lexical_store() -> LexicalStore: ...  # composition.py
```
