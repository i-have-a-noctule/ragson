# Connection Catalog & Control-Plane Storage Implementation

## Overview

This module defines the infrastructure type catalog, the connection value objects, env and builtin discovery, and the SQLite store for UI-created infrastructure connections. It reuses the provider primitives and does not duplicate them.

## Files to Modify/Create

- `domain/infrastructure/__init__.py` (new): empty.
- `domain/infrastructure/schemas.py` (new): `InfrastructureKind(StrEnum)`.
- `infrastructure/connections/__init__.py` (new): empty.
- `infrastructure/connections/schemas.py` (new): `InfrastructureType`, `InfrastructureTypeSpec`, `InfrastructureConnection`, `InfrastructureCredentials`, `StoredInfrastructureConnection`, `InfrastructureConnectionStatus`. Exact fields are in `03-design.md` § Data Structures.
- `infrastructure/connections/errors.py` (new):
  - `UnknownInfrastructureTypeError(ValueError)`.
  - `UnknownInfrastructureConnectionError(KeyError)`, which overrides `__str__` to return `"unknown infrastructure connection: {id}"`.
  - `ReadOnlyInfrastructureConnectionError(RuntimeError)`.
  - `InvalidInfrastructureConfigurationError(ValueError)`.
  - `InfrastructureConnectionStoreError(RuntimeError)`.
  - `ActiveInfrastructureConnectionError(RuntimeError)`, whose message is `"connection {id} is active for {kind}; activate another first"`.
  - `InfrastructureConnectionLockedError(RuntimeError)`.
- `infrastructure/connections/registry.py` (new): `INFRASTRUCTURE_CATALOG: Mapping[InfrastructureType, InfrastructureTypeSpec]` (`MappingProxyType`), plus `infrastructure_type_spec(value: str) -> InfrastructureTypeSpec`, which raises `UnknownInfrastructureTypeError`. Field table: `03-design.md` § Catalog.
- `infrastructure/connections/environment_connections.py` (new): `ENVIRONMENT_CONNECTION_PREFIX = "env:"`, `environment_connection_id(infrastructure_type) -> str`, `discover_environment_connections(environment: Mapping[str, str]) -> list[InfrastructureCredentials]`.
- `infrastructure/connections/builtin_connections.py` (new): `CHROMA_CONNECTION_ID = "builtin:chroma"`, `SQLITE_CONNECTION_ID = "builtin:sqlite"`, `BUILTIN_CONNECTION_PREFIX = "builtin:"`, `builtin_connections(settings: Settings) -> list[InfrastructureCredentials]`.
- `infrastructure/connections/base.py` (new): `InfrastructureConnectionStore(Protocol)`.
- `infrastructure/connections/sqlite_connection_store.py` (new): `SQLiteInfrastructureConnectionStore(database_path: Path)`.
- `infrastructure/connections/schema.sql` (new): the three tables from `03-design.md`.

## Implementation Guidelines

### Reuse, don't move

Import the following from their current modules:
- `from infrastructure.providers.schemas import CredentialFieldSpec, CredentialFieldKind, ConnectionSource, ConnectionState, STATIC_REVISION`
- `from infrastructure.providers.secret_cipher import SecretCipher, secret_hint`

Do not move them into a shared package in this change.

### Catalog (orientative)

```python
def _field(
    name, label, kind, *, required, environment_variable, placeholder=None
) -> CredentialFieldSpec:
    return CredentialFieldSpec(name, label, kind, required, environment_variable, placeholder)


_INFRASTRUCTURE_SPECS = (
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.QDRANT,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Qdrant",
        credential_fields=(
            _field(
                "url",
                "URL",
                CredentialFieldKind.URL,
                required=True,
                environment_variable="QDRANT_URL",
                placeholder="http://localhost:6333",
            ),
            _field(
                "api_key",
                "API key",
                CredentialFieldKind.SECRET,
                required=False,
                environment_variable="QDRANT_API_KEY",
            ),
        ),
        environment_activation_variable_sets=(("QDRANT_URL",),),
        documentation_url="https://qdrant.tech/documentation/",
    ),
    # ... chroma, pgvector, weaviate, pinecone, sqlite (user_creatable=False), postgres, mongodb, neo4j
)
INFRASTRUCTURE_CATALOG = MappingProxyType(
    {spec.infrastructure_type: spec for spec in _INFRASTRUCTURE_SPECS}
)
```

### Env discovery

Mirror `infrastructure/providers/environment_connections.py`:
- `_is_activated(spec, environment)`: true if any activation set has all of its variables present.
- For each field whose `environment_variable` is set in the environment:
  - secret fields go to `secret_values[name] = SecretStr(value)` and `secret_hints[name] = secret_hint(field.kind, value)`;
  - all other fields go to `settings[name]`.
- Each discovered connection is `InfrastructureConnection(connection_id=f"env:{type}", display_name=f"{spec.display_name} (env)", source=ConnectionSource.ENVIRONMENT, kind=spec.kind, ...)`.
- Skip `SQLITE`, which has no activation sets.
- Chroma is discovered only when `CHROMA_HOST` is set. `builtin:chroma` is always present as well.

### Builtins

```python
def builtin_connections(settings: Settings) -> list[InfrastructureCredentials]:
    chroma = InfrastructureConnection(
        connection_id=CHROMA_CONNECTION_ID,
        infrastructure_type=InfrastructureType.CHROMA,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Chroma (default)",
        source=ConnectionSource.BUILTIN,
        settings={"host": settings.chroma_host, "port": str(settings.chroma_port)},
        secret_hints={},
    )
    sqlite = InfrastructureConnection(
        connection_id=SQLITE_CONNECTION_ID,
        infrastructure_type=InfrastructureType.SQLITE,
        kind=InfrastructureKind.DATABASE,
        display_name="SQLite (default)",
        source=ConnectionSource.BUILTIN,
        settings={"path": str(settings.history_database_path)},
        secret_hints={},
    )
    return [InfrastructureCredentials(chroma, {}), InfrastructureCredentials(sqlite, {})]
```

### Store Protocol (`base.py`)

```python
class InfrastructureConnectionStore(Protocol):
    def list_connections(self) -> list[StoredInfrastructureConnection]: ...
    def get_connection(self, connection_id: str) -> StoredInfrastructureConnection: ...
    def insert_connection(self, connection: StoredInfrastructureConnection) -> None: ...
    def update_connection(self, connection: StoredInfrastructureConnection) -> None: ...
    def delete_connection(
        self, connection_id: str
    ) -> None: ...  # also deletes status + kind default rows
    def replace_encrypted_secrets(self, connection_id: str, token: bytes) -> None: ...
    def get_status(self, connection_id: str) -> InfrastructureConnectionStatus | None: ...
    def list_statuses(self) -> dict[str, InfrastructureConnectionStatus]: ...
    def save_status(self, connection_id: str, status: InfrastructureConnectionStatus) -> None: ...
    def list_kind_defaults(self) -> dict[InfrastructureKind, str]: ...
    def save_kind_default(
        self, kind: InfrastructureKind, connection_id: str | None
    ) -> None: ...  # None deletes
```

### SQLite store

Copy the structure of `infrastructure/providers/sqlite_connection_store.py` line for line:
- `__init__` creates the directory with mode 0700 and touches the file with mode 0600.
- It runs `PRAGMA journal_mode=WAL` and `executescript(SCHEMA_SQL)`, then chmods the `-wal`/`-shm` sidecars.
- Each call opens a new connection with `row_factory=sqlite3.Row` and runs inside `with closing(connection), connection:`.
- Upserts use `INSERT OR REPLACE`.
- `sqlite3.Error` and `OSError` are wrapped in `InfrastructureConnectionStoreError`.
- JSON columns are written with `json.dumps(..., sort_keys=True)`.

The store points at the same file as the provider store, `settings.provider_connections_database_path`. Both run `CREATE TABLE IF NOT EXISTS`, so they coexist safely.

## Dependencies

- `infrastructure/providers/schemas.py` (`CredentialFieldSpec`, `CredentialFieldKind`, `ConnectionSource`, `ConnectionState`, `STATIC_REVISION`).
- `infrastructure/providers/secret_cipher.py` (`secret_hint`).
- `config.Settings` (`chroma_host`, `chroma_port`, `history_database_path`).

## Integration Notes

- Module 02 consumes `INFRASTRUCTURE_CATALOG`, `discover_environment_connections`, `builtin_connections` and `SQLiteInfrastructureConnectionStore`.
- Modules 03 and 04 consume only `InfrastructureCredentials.value(name)` to read settings and secrets uniformly.
- Connection id formats:
  - `builtin:chroma` and `builtin:sqlite`;
  - `env:<infrastructure_type>`;
  - `usr_<uuid4 hex>` (prefix constant `USER_CONNECTION_PREFIX`, defined in module 02).
