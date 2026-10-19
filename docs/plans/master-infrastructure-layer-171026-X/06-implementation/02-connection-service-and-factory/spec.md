# Connection Service, Resolver & Factory Implementation

## Overview

This module is the application layer for infrastructure connections:
- CRUD and validation of connections;
- encrypted secrets;
- the active connection for each kind;
- a resolver that turns the active connection into a revision key;
- a factory that builds and caches store clients by that key and evicts them when a connection changes;
- connection probes.

## Files to Modify/Create

- `application/infrastructure/__init__.py` (new)
- `application/infrastructure/schemas.py` (new): `InfrastructureKey`, `ResolvedInfrastructureKey`, `InfrastructureDefault`, the views, requests, `DatabaseCopyStatus` and `InfrastructureChange` (see `03-design.md`).
- `application/infrastructure/service.py` (new): `InfrastructureConnectionService`.
- `application/infrastructure/resolution.py` (new): `InfrastructureResolver`.
- `application/infrastructure/factory.py` (new): `InfrastructureFactory`.
- `application/infrastructure/connection_testing.py` (new): `probe_infrastructure_connection`, `run_infrastructure_connection_test`, `run_and_store_infrastructure_connection_test`.
- `application/infrastructure/catalog_views.py` (new): `infrastructure_type_views()`. Mirror `application/providers/catalog_views.py`.

## Implementation Guidelines

### Service: `InfrastructureConnectionService`

Constructor, keyword-only:

```python
def __init__(self, *, settings: Settings, store: InfrastructureConnectionStore,
             cipher: SecretCipher | None,
             environment_connections: list[InfrastructureCredentials],
             builtin_connections: list[InfrastructureCredentials]) -> None
```

Methods (mirror `application/providers/service.py`):

- `secrets_storage_available -> bool` (property).
- `add_change_listener(listener: Callable[[str], None])` and `_notify_changed(connection_id)`.
- `list_connections() -> list[InfrastructureConnectionView]`: builtins first, then env connections sorted by type, then user connections sorted by display name. Each view has `active` set (by comparing with `active_connection_id(kind)`) and `status` filled in.
- `get_connection(id) -> InfrastructureConnectionView` and `get_credentials(id) -> InfrastructureCredentials`. Lookup order:
  - the builtin dict;
  - the env dict;
  - `usr_` ids go to the store and their secrets are decrypted;
  - anything else raises `UnknownInfrastructureConnectionError`.
- `connection_status(id) -> InfrastructureConnectionStatus`:
  - `LOCKED` for a user connection whose `encrypted_secrets` cannot be decrypted (no cipher, or the wrong key);
  - otherwise the stored status, or `UNVERIFIED`.
- `create_connection(request)`:
  1. Reject types with `user_creatable=False` (`InvalidInfrastructureConfigurationError`).
  2. Validate the settings and secrets against the spec. Reuse the provider-style module functions (`_validated_setting_values`, `_validated_secret_values`, `_ensure_required_fields`); `URL` fields go through `infrastructure.providers.credentials.validate_api_base`.
  3. Encrypt the secrets with `cipher.encrypt(connection_id, secrets)`. If secrets are present but there is no cipher, raise `ProviderSecretsUnavailableError` (reused, same message).
  4. Insert the row.
  5. **Auto-activate** when `active_connection_id(spec.kind)` is `None`, by calling `store.save_kind_default(kind, connection_id)`.
  6. Log `infrastructure_connection_created`.
- `update_connection(id, request)`:
  - Raise `ReadOnlyInfrastructureConnectionError` for `env:` and `builtin:` ids.
  - Merge the secrets: a `None` value clears the field (rejected for required fields), a missing key keeps it.
  - Bump `updated_at`. Reset the status to `UNVERIFIED` when `request.changes_credentials`.
  - Call `_notify_changed(id)`.
- `delete_connection(id)`:
  - Read-only guard.
  - Raise `ActiveInfrastructureConnectionError` if the connection is the active one for its kind.
  - Delete the row, then call `_notify_changed`.
- `save_status(id, status)`.
- `kind_default(kind) -> InfrastructureDefault`, with this precedence:
  1. A stored UI default (`store.list_kind_defaults()`) whose connection exists and is not locked → `source="user"`. If it is broken, log `infrastructure_default_broken` and continue.
  2. The matching `Settings` field (`vector_store_connection_id`, `database_connection_id`, `graph_store_connection_id`), if that connection exists → `"environment"`.
  3. A fallback:
     - vector store: `builtin:chroma`, or `env:<type>` when exactly one env vector connection was discovered and `CHROMA_HOST` is unset;
     - database: `builtin:sqlite`, or the single discovered env database connection;
     - graph store: `env:neo4j` if discovered.

     These all give `source="fallback"`.
  4. Otherwise `InfrastructureDefault(None, "none")`. This is reachable only for `GRAPH_STORE`.
- `active_connection_id(kind) -> str | None`, which returns `kind_default(kind).connection_id`.
- `defaults_view() -> InfrastructureDefaultsView`.
- `update_defaults(active: dict[InfrastructureKind, str | None]) -> dict[InfrastructureKind, tuple[str | None, str | None]]`:
  - First validate every non-null id: it must exist, its spec kind must match the key, and it must not be locked (`InfrastructureConnectionLockedError`).
  - Then save each entry.
  - Return the `(previous, current)` active ids per kind, which module 06 uses to trigger side effects.
- `rotate_secrets() -> SecretRotationReport` (reuse the dataclass from `application/providers/schemas.py`). Same loop as `ProviderConnectionService.rotate_secrets`.
- `revision_of(id) -> str`, which returns `connection.revision`.

### Resolver: `InfrastructureResolver`

```python
class InfrastructureResolver:
    def __init__(self, *, connections: InfrastructureConnectionService) -> None: ...

    def resolve(self, kind: InfrastructureKind) -> InfrastructureKey | None:
        connection_id = self._connections.active_connection_id(kind)
        if connection_id is None:
            return None
        return InfrastructureKey(connection_id, self._connections.revision_of(connection_id))

    def resolve_strategy_key(self) -> ResolvedInfrastructureKey:
        return ResolvedInfrastructureKey(
            vector_store=self.resolve(InfrastructureKind.VECTOR_STORE),  # never None
            graph_store=self.resolve(InfrastructureKind.GRAPH_STORE),
        )

    def graph_enabled(self) -> bool:
        return self.resolve(InfrastructureKind.GRAPH_STORE) is not None
```

### Factory: `InfrastructureFactory`

Mirror `application/providers/factory.py`:

```python
MAX_CACHED_CLIENTS = 16


class InfrastructureFactory:
    def __init__(self, *, connections: InfrastructureConnectionService) -> None:
        self._clients: OrderedDict[InfrastructureKey, VectorStore | AppDatabase | GraphStore] = (
            OrderedDict()
        )
        self._retired: list[...] = []
        self._lock = Lock()
        connections.add_change_listener(self.evict_connection)

    def vector_store(self, key: InfrastructureKey) -> VectorStore: ...
    def app_database(self, key: InfrastructureKey) -> AppDatabase: ...
    def graph_store(self, key: InfrastructureKey | None) -> GraphStore | None: ...
    def build_untracked(
        self, credentials: InfrastructureCredentials
    ) -> VectorStore | AppDatabase | GraphStore: ...
    def evict_connection(
        self, connection_id: str
    ) -> None:  # move matching clients to self._retired
        ...
    def close_all(self) -> None:  # close cached + retired; swallow + log errors
        ...
```

- The cached getter checks `credentials.connection.revision == key.revision`. On a mismatch it raises `UnknownInfrastructureConnectionError`, the same safety check as the provider factory's `_current_credentials`.
- The builder dispatches on `InfrastructureType` to the constructors from modules 03 and 04, with lazy imports:

```python
def _build(self, credentials):
    match credentials.connection.infrastructure_type:
        case InfrastructureType.CHROMA:
            return ChromaVectorStore(
                host=credentials.value("host"), port=int(credentials.value("port"))
            )
        case InfrastructureType.QDRANT:
            from infrastructure.stores.qdrant_store import QdrantVectorStore  # noqa: PLC0415

            return QdrantVectorStore(
                url=credentials.value("url"), api_key=credentials.value("api_key")
            )
        # pgvector, weaviate, pinecone, sqlite, postgres, mongodb, neo4j ...
```

- Building a client counts as connecting, so the builder catches exceptions and re-raises them as `InfrastructureUnavailableError(RuntimeError)` with the cause message (add it to `infrastructure/connections/errors.py`). The API maps it to 503.
- Ruff caps complexity at 10. If the match grows too large, split it into one builder function per kind (`_build_vector_store`, `_build_app_database`, `_build_graph_store`).

### Connection testing

- `probe_infrastructure_connection(credentials, factory) -> InfrastructureConnectionStatus` works like this:
  1. Build an untracked client and time it with `perf_counter()`.
  2. Call the kind's reachability check: `heartbeat()` for a vector store, `is_reachable()` for a database or graph store.
  3. Always `close()` the client in a `finally`.
- The result is:
  - on success: `state=OK` with `latency_ms`;
  - on failure: `state=FAILING` with `error=redact_secrets(str(error), list(secret values))`. A boolean `False` becomes `"unreachable"`.
- `run_infrastructure_connection_test(connection_id, *, connections, factory)` saves the status and logs `infrastructure_connection_tested`.
- `run_and_store_infrastructure_connection_test` is the background wrapper. It catches everything with `logger.exception(...)` and saves `FAILING`.

## Dependencies

- Module 01 (catalog, store, schemas).
- Module 03: `SqlAppDatabase.for_sqlite(path)`, `SqlAppDatabase.for_postgres(url)`, `MongoAppDatabase(url, database_name)`.
- Module 04: `QdrantVectorStore`, `PgvectorVectorStore`, `WeaviateVectorStore`, `PineconeVectorStore`, `ChromaVectorStore`.
- `Neo4jGraphStore(uri, user, password, database=None)`. Add an optional `database` kwarg to `infrastructure/stores/neo4j_store.py` and pass it to `driver.session(database=...)`.
- From the providers packages: `SecretCipher`, `ProviderSecretsUnavailableError`, `SecretRotationReport`, `redact_secrets`, `validate_api_base`.

## Integration Notes

- Module 06 calls `connections.update_defaults(...)` and receives `(previous, current)` per kind to decide whether to reindex or copy.
- Module 07 maps errors to HTTP:
  - 404: `UnknownInfrastructureConnectionError`;
  - 409: `ReadOnly…`, `Active…`, `Locked…`, `ProviderSecretsUnavailableError`;
  - 422: `InvalidInfrastructureConfigurationError`, `UnknownInfrastructureTypeError`;
  - 503: `InfrastructureConnectionStoreError`, `InfrastructureUnavailableError`, `SecretDecryptionError`.
