# Connection Storage & Secrets Implementation

## Overview

This module covers three things:
- persisting user-created connections in `data/providers.sqlite3`, with their secrets encrypted by MultiFernet;
- discovering read-only env connections from native vendor env variables;
- always exposing the `builtin:local` connection.

## Files to Modify/Create

- `infrastructure/providers/errors.py` (new): the error classes listed below.
- `infrastructure/providers/schemas.py` (new): `ConnectionSource`, `ConnectionState`, `CapabilityCheck`, `ConnectionStatus`, `ProviderConnection`, `ConnectionCredentials`, plus `StoredConnection` (a private row shape). Field lists are in `03-design.md`.
- `infrastructure/providers/secret_cipher.py` (new):
  - `SecretCipher` with `encrypt`, `decrypt`, `rotate`;
  - `build_secret_cipher(master_keys: SecretStr | None) -> SecretCipher | None`;
  - `mask_secret(value: str) -> str`.
- `infrastructure/providers/base.py` (new): the `ProviderConnectionStore` Protocol.
- `infrastructure/providers/schema.sql` (new): the DDL from `03-design.md`.
- `infrastructure/providers/sqlite_connection_store.py` (new): `SQLiteProviderConnectionStore`.
- `infrastructure/providers/environment_connections.py` (new): `read_provider_environment(env_file: Path) -> dict[str, str]` and `discover_environment_connections(environment: Mapping[str, str]) -> list[ConnectionCredentials]`.
- `infrastructure/providers/builtin_connections.py` (new): `LOCAL_CONNECTION_ID = "builtin:local"` and `local_connection() -> ConnectionCredentials`.

## Implementation Guidelines

### errors.py
```python
class UnknownProviderTypeError(ValueError): ...


class UnknownProviderConnectionError(KeyError): ...  # .connection_id


class ReadOnlyConnectionError(RuntimeError): ...  # env/builtin edits


class ProviderSecretsUnavailableError(RuntimeError): ...  # no master key


class SecretDecryptionError(RuntimeError): ...  # bad token / id mismatch / rotated-away key


class InvalidProviderConfigurationError(
    ValueError
): ...  # bad fields, capabilities not in spec, bad URL, bad SA JSON


class CapabilityNotEnabledError(ValueError): ...  # .connection_id .capability


class LocalModelNotDownloadedError(RuntimeError): ...  # .model_id


class ProviderConnectionStoreError(RuntimeError): ...  # sqlite3.Error wrapper
```

### SecretCipher (orientative)
```python
class SecretCipher:
    def __init__(self, fernet_keys: list[bytes]) -> None:
        self._multi_fernet = MultiFernet([Fernet(key) for key in fernet_keys])

    def encrypt(self, connection_id: str, secrets: dict[str, str]) -> bytes:
        payload = json.dumps(
            {"connection_id": connection_id, "secrets": secrets}, separators=(",", ":")
        )
        return self._multi_fernet.encrypt(payload.encode())

    def decrypt(self, connection_id: str, token: bytes) -> dict[str, str]:
        try:
            payload = json.loads(self._multi_fernet.decrypt(token))
        except (InvalidToken, ValueError) as error:
            raise SecretDecryptionError(f"cannot decrypt secrets for {connection_id}") from error
        if payload.get("connection_id") != connection_id:
            raise SecretDecryptionError(f"secrets do not belong to {connection_id}")
        return payload["secrets"]

    def rotate(self, token: bytes) -> bytes:
        return self._multi_fernet.rotate(token)
```
- `build_secret_cipher`:
  - Split on `,`, strip whitespace and drop empty entries.
  - Each key must pass `Fernet(key)`. On a `ValueError`, raise `InvalidProviderConfigurationError("PROVIDER_SECRETS_MASTER_KEYS contains an invalid Fernet key")`, and never include the key in the message.
  - Return `None` when the setting is unset or empty.
- `mask_secret(value)`: return `f"{value[:3]}…{value[-4:]}"` when `len(value) >= 12`, otherwise `"set"`. For a `JSON_SECRET` field, show `client_email` when the JSON contains it, otherwise `"set"`.

### SQLiteProviderConnectionStore
Mirror `infrastructure/history/sqlite_store.py`: `SCHEMA_SQL` comes from `importlib.resources`, connections use `closing(sqlite3.connect(path, timeout=CONNECT_TIMEOUT_SECONDS))`, `row_factory = sqlite3.Row`, and WAL is set at init.

Before the first connect:
- `path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)`.
- After the file is created, call `os.chmod(path, 0o600)`. Apply the same mode to the `-wal` and `-shm` files when they exist.

Protocol methods, all synchronous:
```python
class ProviderConnectionStore(Protocol):
    def list_connections(self) -> list[StoredConnection]: ...
    def get_connection(
        self, connection_id: str
    ) -> StoredConnection: ...  # raises UnknownProviderConnectionError
    def insert_connection(self, connection: StoredConnection) -> None: ...
    def update_connection(self, connection: StoredConnection) -> None: ...
    def delete_connection(
        self, connection_id: str
    ) -> None: ...  # also deletes its status row and role defaults referencing it
    def replace_encrypted_secrets(
        self, connection_id: str, token: bytes
    ) -> None: ...  # for rotation
    def get_status(self, connection_id: str) -> ConnectionStatus | None: ...
    def save_status(self, connection_id: str, status: ConnectionStatus) -> None: ...
    def list_role_defaults(self) -> dict[ProviderRole, ProviderSelection]: ...
    def save_role_default(
        self, role: ProviderRole, selection: ProviderSelection | None
    ) -> None: ...  # None deletes
```
`StoredConnection` is a frozen dataclass that mirrors the table columns. `encrypted_secrets` is `bytes | None`. `enabled_capabilities`, `settings` and `secret_hints` are decoded from JSON.

### Environment discovery
```python
def read_provider_environment(env_file: Path) -> dict[str, str]:
    file_values = {key: value for key, value in dotenv_values(env_file).items() if value}
    return {**file_values, **{key: value for key, value in os.environ.items() if value}}
```
`discover_environment_connections(environment)` builds one connection for each `ProviderTypeSpec` (except `local`) that has at least one complete activation set:
- `connection_id = f"env:{spec.provider_type}"`, `display_name = f"{spec.display_name} (env)"`, `source = ENVIRONMENT`, `revision = "static"`.
- `enabled_capabilities = spec.capabilities`. The compatible types get all of their declared capabilities.
- `settings`: every non-secret credential field that has a value in the environment.
- `secret_values`: every secret field that has a value.
- Bedrock profile mode: add `settings["aws_profile_name"] = environment["AWS_PROFILE"]`. Profile names are allowed for env connections only.
- Vertex: when `GOOGLE_APPLICATION_CREDENTIALS` is set, add `settings["vertex_credentials_path"]` for env connections only. Module 05 passes it as `vertex_credentials` (a path string), which is safe because the operator controls it. Without it, LiteLLM uses ADC.
- `secret_hints = {field: mask_secret(value)}`.

The env view is computed once, in `ProviderConnectionService.__init__` (module 06). Changing env requires a restart, which matches how `Settings` already behaves.

### Builtin local
`local_connection()` returns `ConnectionCredentials` with `connection_id="builtin:local"`, `provider_type=LOCAL`, `source=BUILTIN`, `enabled_capabilities={EMBEDDING, RERANK}`, empty `settings` and secrets, and `revision="static"`. Its status is always computed live from the downloaded models (module 07), never stored.

## Dependencies

- `cryptography==50.0.2` (module 01).
- Module 02 (roles and selections).
- Module 03 (catalog).
- `python-dotenv`, which is transitive.

## Integration Notes

- Only module 06 (`ProviderConnectionService`) talks to the store and the cipher. No adapter or API code imports them directly.
- `ConnectionCredentials.secret_values` stores `SecretStr` values, so a `repr` or log line never prints them. Module 05 calls `.get_secret_value()` only while it builds the LiteLLM kwargs.
