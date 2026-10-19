# Generic Connections Implementation

## Overview

Collapse the two near-clone connection stacks (`provider_connections/` + `connections/` in infrastructure, `providers/` + `infrastructure/` in application) into one generic module: one `ConnectionStore` ABC over unified SQLite tables keyed by `connection_domain`, one set of shared schemas, one environment/builtin discovery, one `ConnectionService` base class. Providers and infrastructure keep only what genuinely differs: their type catalog, defaults model, activation rules and probes. A one-shot migration moves rows from the four legacy tables.

## Files to Modify/Create

`rag_server/infrastructure/connections/` (single home):
- `base.py` — `ConnectionStore` ABC.
- `schemas.py` — `ConnectionDomain`, `ConnectionSource`, `ConnectionState`, `CredentialFieldKind`, `CredentialFieldSpec`, `ConnectionTypeSpec`, `StoredConnection`, `ConnectionCheck`, `ConnectionStatus`, `ConnectionDefault`, `ConnectionCredentials`, `STATIC_REVISION`, prefixes.
- `errors.py` — merged: root `ConnectionManagementError(Exception)` (not `ConnectionError`, which shadows the builtin), `UnknownConnectionError(ConnectionManagementError, KeyError)`, `UnknownConnectionTypeError`, `InvalidConnectionConfigurationError`, `ReadOnlyConnectionError`, `ConnectionStoreError`, `LockedConnectionError`, `SecretsStorageUnavailableError`; domain-specific errors stay in their application packages.
- `sqlite_connection_store.py` — `SQLiteConnectionStore(ConnectionStore)` (one copy of `_restrict_file_permissions`, `_connect`, `_fetch_all`, `_execute`).
- `schema.sql` — unified tables.
- `legacy_migration.py` (new) — `migrate_legacy_connection_tables(connection: sqlite3.Connection) -> LegacyMigrationReport`.
- `builtin_connections.py`, `environment_connections.py` — one implementation each, parameterised by a catalog.
- `secret_cipher.py`, `credentials.py`, `redaction.py`, `versions.py` — moved once (from `provider_connections/`), unchanged logic.
- Delete `rag_server/infrastructure/provider_connections/` entirely.

`rag_server/infrastructure/catalogs/`:
- `schemas.py` — `ProviderType`, `ProviderTypeSpec(ConnectionTypeSpec)`, `InfrastructureType`, `InfrastructureTypeSpec(ConnectionTypeSpec)`, `LocalModelSpec`, `LocalModelState`, `LocalModelLanguages`.
- `provider_catalog.py` (`PROVIDER_CATALOG`, `provider_type_spec`), `local_model_catalog.py` (`LOCAL_MODEL_CATALOG`, `local_model_spec`) — split of the 534-line `registry.py`.
- `infrastructure_catalog.py` (`INFRASTRUCTURE_CATALOG`, `infrastructure_type_spec`).

`rag_server/application/connections/` (new):
- `service.py` — `ConnectionService[ConnectionViewT, TypeSpecT]` generic ABC with the shared CRUD/secret/listener logic.
- `schemas.py` — shared request/view models: `CreateConnectionRequest`, `UpdateConnectionRequest`, `CredentialFieldView`, `ConnectionTypeView`, `SecretRotationReport`.
- `validation.py` — `validated_setting_values`, `validated_secret_values`, `ensure_required_fields`, `ensure_clearable` (one copy; today duplicated in both services).

`rag_server/application/providers/service.py`, `application/infrastructure/service.py` — subclasses of `ConnectionService`; their duplicated helpers are deleted.

API: `api/providers/router.py`, `api/infrastructure/router.py` keep their routes; request bodies use the shared schemas; `ProviderCatalogResponse`/`InfrastructureCatalogResponse` → one generic `ConnectionCatalogResponse[TypeViewT]` in `api/schemas.py`.

## Implementation Guidelines

### Unified schema (`schema.sql`)

```sql
CREATE TABLE IF NOT EXISTS connections (
    connection_id TEXT PRIMARY KEY,
    connection_domain TEXT NOT NULL CHECK (connection_domain IN ('provider', 'infrastructure')),
    connection_type TEXT NOT NULL,
    display_name TEXT NOT NULL,
    enabled_capabilities TEXT NOT NULL DEFAULT '[]',
    settings TEXT NOT NULL,
    secret_hints TEXT NOT NULL,
    encrypted_secrets BLOB,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connection_statuses (
    connection_id TEXT PRIMARY KEY REFERENCES connections(connection_id) ON DELETE CASCADE,
    state TEXT NOT NULL,
    checked_at TEXT,
    checks TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS connection_defaults (
    connection_domain TEXT NOT NULL CHECK (connection_domain IN ('provider', 'infrastructure')),
    slot TEXT NOT NULL,
    connection_id TEXT NOT NULL,
    model TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (connection_domain, slot)
);
```

- `slot` = `ProviderRole.value` for providers, `InfrastructureKind.value` for infrastructure. Slot validation (the old `CHECK (role IN ...)` / `CHECK (kind IN ...)`) moves into the services (they own the enums).
- `PRAGMA foreign_keys = ON` in `_connect`; `delete_connection` relies on cascade for statuses and deletes defaults explicitly (defaults reference connections from both env and stored sources, so no FK there).
- JSON columns are always written with `json.dumps(..., sort_keys=True)` (providers did not sort; infrastructure did).

### Shared schemas

```python
class ConnectionDomain(StrEnum):
    PROVIDER = "provider"
    INFRASTRUCTURE = "infrastructure"


class ConnectionTypeSpec(FrozenModel):
    connection_type: str
    display_name: str
    credential_fields: tuple[CredentialFieldSpec, ...]
    environment_activation_variable_sets: tuple[tuple[str, ...], ...]
    documentation_url: str | None = None

    def credential_field(self, field_name: str) -> CredentialFieldSpec: ...   # was duplicated on both specs


class StoredConnection(FrozenModel):
    connection_id: str
    connection_domain: ConnectionDomain
    connection_type: str
    display_name: str
    enabled_capabilities: tuple[str, ...] = ()
    settings: dict[str, str]
    secret_hints: dict[str, str]
    encrypted_secrets: bytes | None = Field(default=None, repr=False)
    created_at: datetime
    updated_at: datetime

    @property
    def revision(self) -> str:
        return self.updated_at.isoformat()


class ConnectionCheck(FrozenModel):
    check_name: str
    ok: bool
    latency_ms: float | None = None
    error: str | None = None


class ConnectionStatus(FrozenModel):
    state: ConnectionState
    checked_at: datetime | None = None
    checks: tuple[ConnectionCheck, ...] = ()


class ConnectionDefault(FrozenModel):
    slot: str
    connection_id: str
    model: str | None = None


class ConnectionCredentials(FrozenModel):
    connection_id: str
    secret_values: dict[str, SecretStr] = Field(repr=False)
    setting_values: dict[str, str] = {}

    def secret(self, field_name: str) -> str | None: ...
    def value(self, field_name: str) -> str | None: ...
```

- `CapabilityCheck` (providers) becomes `ConnectionCheck` with `check_name = capability.value`; `InfrastructureConnectionStatus(latency_ms, error)` becomes a status with one check named after the kind (`check_name = kind.value`). Views expose the same information (module 14 updates the frontend status rendering).
- Provider/infrastructure **typed** connection views (`ProviderConnectionView`, `InfrastructureConnectionView`) remain separate in their application `schemas.py` because they carry different typed fields (`provider_type` + `enabled_capabilities` vs `infrastructure_type` + `kind`); both extend a shared `ConnectionView` base in `application/connections/schemas.py` (`connection_id`, `display_name`, `source`, `settings`, `secret_hints`, `editable`, `status`, `created_at`, `updated_at`).
- `ProviderSelection` (connection_id + model) is a `ConnectionDefault` projection; `RoleDefault`/`InfrastructureDefault` keep their application-level shapes (they add `source: RoleDefaultSource`), built from `ConnectionDefault`.
- `ResolvedRoleKey` and `InfrastructureKey` (both `connection_id` + `revision`) collapse into one `ConnectionKey(FrozenModel)` in `application/connections/schemas.py`; `ResolvedRoleKey` keeps its extra `model` + `via_fallback` by extending it.

### `ConnectionStore` ABC

```python
class ConnectionStore(ABC):
    @final
    def list_connections(self, domain: ConnectionDomain) -> tuple[StoredConnection, ...]: ...
    @final
    def get_connection(self, connection_id: str) -> StoredConnection: ...          # raises UnknownConnectionError
    @final
    def insert_connection(self, connection: StoredConnection) -> None: ...
    @final
    def update_connection(self, connection: StoredConnection) -> None: ...
    @final
    def delete_connection(self, connection_id: str) -> None: ...
    @final
    def replace_encrypted_secrets(self, connection_id: str, encrypted_secrets: bytes) -> None: ...
    @final
    def get_status(self, connection_id: str) -> ConnectionStatus | None: ...
    @final
    def list_statuses(self, domain: ConnectionDomain) -> dict[str, ConnectionStatus]: ...
    @final
    def save_status(self, connection_id: str, status: ConnectionStatus) -> None: ...
    @final
    def list_defaults(self, domain: ConnectionDomain) -> tuple[ConnectionDefault, ...]: ...
    @final
    def save_default(self, domain: ConnectionDomain, default: ConnectionDefault) -> None: ...
    @final
    def clear_default(self, domain: ConnectionDomain, slot: str) -> None: ...
```

Each public method wraps `sqlite3.Error` into `ConnectionStoreError(operation=...)` and delegates to `_`-hooks; hooks return `None` for missing rows and the base raises `UnknownConnectionError(connection_id=...)`. `save_role_default(role, None)` / `save_kind_default(kind, None)` become `clear_default` (no `None`-means-delete overloading).

Corrupt `checks` JSON: the provider store's silent `checks=[]` fallback (`sqlite_connection_store.py:78-81`) becomes a structured warning `connection_status_unreadable` plus `ConnectionStatus(state=ConnectionState.UNVERIFIED)` — the status view then shows "unverified", which is the truthful state (the infrastructure store had no fallback at all).

### Legacy migration

```python
# rag_server/infrastructure/connections/legacy_migration.py
LEGACY_TABLES = ("provider_connections", "provider_connection_status", "provider_role_defaults",
                 "infrastructure_connections", "infrastructure_connection_status", "infrastructure_kind_defaults")


class LegacyMigrationReport(FrozenModel):
    connections_migrated: int
    statuses_migrated: int
    defaults_migrated: int


def migrate_legacy_connection_tables(connection: sqlite3.Connection) -> LegacyMigrationReport: ...
```

- Runs inside `SQLiteConnectionStore.__init__` after `schema.sql`, in one transaction, only when any legacy table exists.
- Copies `provider_connections` → `connections(connection_domain='provider', connection_type=provider_type, enabled_capabilities=...)`; `infrastructure_connections` → `connections(connection_domain='infrastructure', connection_type=infrastructure_type, enabled_capabilities='[]')`.
- Provider statuses copy `checks` as-is (re-keyed `capability` → `check_name`, `ok`, `latency_ms`, `error` — inspect the stored `CapabilityCheck` JSON field names and map them); infrastructure statuses become one-check arrays.
- `provider_role_defaults(role, connection_id, model)` → `connection_defaults('provider', role, connection_id, model)`; `infrastructure_kind_defaults(kind, connection_id)` → `connection_defaults('infrastructure', kind, connection_id, NULL)`.
- Drops the six legacy tables at the end of the transaction. Logs `legacy_connection_tables_migrated` with the report counts.
- `INSERT OR IGNORE` so a crash-and-retry never duplicates rows.

### `ConnectionService` base

```python
class ConnectionService(ABC, Generic[ConnectionViewT, TypeSpecT]):
    domain: ClassVar[ConnectionDomain]

    def __init__(self, *, store: ConnectionStore, cipher: SecretCipher | None, environment_connections: Sequence[StoredConnection], builtin_connections: Sequence[StoredConnection]) -> None: ...

    @final
    def list_connections(self) -> tuple[ConnectionViewT, ...]: ...
    @final
    def connection_view(self, connection_id: str) -> ConnectionViewT: ...
    @final
    def get_credentials(self, connection_id: str) -> ConnectionCredentials: ...
    @final
    def connection_status(self, connection_id: str) -> ConnectionStatus: ...
    @final
    def create_connection(self, request: CreateConnectionRequest) -> ConnectionViewT: ...
    @final
    def update_connection(self, connection_id: str, request: UpdateConnectionRequest) -> ConnectionViewT: ...
    @final
    def delete_connection(self, connection_id: str) -> None: ...
    @final
    def save_status(self, connection_id: str, status: ConnectionStatus) -> None: ...
    @final
    def rotate_secrets(self) -> SecretRotationReport: ...
    @final
    def add_change_listener(self, listener: ConnectionChangeListener) -> None: ...
    @property
    @final
    def secrets_storage_available(self) -> bool: ...

    @abstractmethod
    def _type_spec(self, connection_type: str) -> TypeSpecT: ...              # raises UnknownConnectionTypeError
    @abstractmethod
    def _view(self, connection: StoredConnection, status: ConnectionStatus) -> ConnectionViewT: ...
    @abstractmethod
    def _validate_creation(self, request: CreateConnectionRequest, spec: TypeSpecT) -> None: ...   # provider: capabilities; infrastructure: kind/user_creatable
    @abstractmethod
    def _ensure_deletable(self, connection_id: str) -> None: ...             # provider: not referenced by role defaults/local models; infrastructure: not active
```

- Shared private logic moved here once: `_is_read_only` (`builtin:`/`env:` prefixes), `_encrypted`, `_decrypted_secrets`, `_merged_secrets`, `_kept_secrets`, `_secret_hints`, `_can_decrypt`, `_stored_connection_status`, `_read_only_status`, `_notify_changed`, `USER_CONNECTION_PREFIX`, `UNVERIFIED_STATUS`, `LOCKED_STATUS` (duplicated today at `application/infrastructure/service.py:65-83` and `application/providers/service.py:65-84`).
- `ProviderConnectionService(ConnectionService[ProviderConnectionView, ProviderTypeSpec])` keeps provider-only public methods: `default_selection`, `role_defaults_view`, `update_role_defaults`, `validate_selection`, `default_models_for_connection`, `ensure_local_model_unreferenced`.
- `InfrastructureConnectionService(ConnectionService[InfrastructureConnectionView, InfrastructureTypeSpec])` keeps: `kind_default`, `active_connection_id`, `defaults_view`, `update_defaults`, `revision_of`.
- Both read defaults through `store.list_defaults(self.domain)` and write through `save_default`/`clear_default`.
- `ProviderConnectionService._environment_default` stops using `getattr(self._settings, f"{prefix}_connection_id")` / `f"{prefix}_model"` (`service.py:434-435`). New `application/providers/role_settings.py` defines `RoleSettings(FrozenModel)` (`connection_id: str | None`, `model: str | None`) and `role_settings(settings: Settings, role: ProviderRole) -> RoleSettings`, a `match role:` with one explicit `Settings` attribute pair per role and `assert_never` as the default.

### Environment & builtin discovery (one implementation)

```python
def discover_environment_connections(*, domain: ConnectionDomain, catalog: Mapping[str, ConnectionTypeSpec], environment: Mapping[str, str]) -> tuple[StoredConnection, ...]: ...
def builtin_connections(*, domain: ConnectionDomain, specs: Sequence[BuiltinConnectionSpec]) -> tuple[StoredConnection, ...]: ...
```

`environment: Mapping[str, str]` is passed by the composition root from `rag_server.config.read_provider_environment()` (no `os.environ` reads outside `config.py`). `BuiltinConnectionSpec(connection_type, display_name, settings, enabled_capabilities)` lists `builtin:local` (provider) and the infrastructure builtins (Chroma from `Settings.chroma_host/port`, SQLite app database) — the latter built by `config`-aware code in `composition.py`, removing `infrastructure/connections/builtin_connections.py:1`'s `Settings` import.

## Dependencies

- Module 01 (paths), module 11 (`AppDatabase` probes in infrastructure connection testing).

## Integration Notes

- Both `connection_testing.py` modules (provider probes, infrastructure probes) write `ConnectionStatus(checks=...)` via `service.save_status`; infrastructure probing uses `client.is_reachable()` + `client.server_version()` on any `ManagedClient` (module 04), producing one `ConnectionCheck(check_name=kind.value, ok=..., latency_ms=..., error=...)`.
- Wire changes for module 14: infrastructure status objects become `{state, checked_at, checks: [{check_name, ok, latency_ms, error}]}` (was `{state, checked_at, latency_ms, error}`); provider checks key `capability` → `check_name`.
