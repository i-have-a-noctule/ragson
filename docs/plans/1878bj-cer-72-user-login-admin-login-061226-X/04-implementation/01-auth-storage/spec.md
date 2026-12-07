# Auth storage and key files

| | |
|---|---|
| **What changes** | The server can store one admin account, hash a password with bcrypt, sign session JWTs and keep its keys in 0600 files. |
| **Who notices** | Nobody yet (internal). The operator notices that UI secrets work without `PROVIDER_SECRETS_MASTER_KEYS`. |
| **Files** | 11 new · 5 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** No user record and no password hash exist. Saving a secret from the UI fails until the operator sets `PROVIDER_SECRETS_MASTER_KEYS` in `.env`.

**Proposed.** `data/providers.sqlite3` holds an `admin_account` table with one row at most. The server creates `data/auth/session-signing.key` and, when the env var is missing, `data/auth/secrets-master.key`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/pyproject.toml` | `EDIT` | `~+2 −0` | `uv add --package rag-server bcrypt pyjwt`. |
| `uv.lock` | `EDIT` | `~+40 −1` | Lock update from `uv add`. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `+4 −0` | Adds `auth_directory`, `session_signing_key`, `session_lifetime_days`, `trusted_origins`. |
| `apps/server/src/rag_server/infrastructure/key_files.py` | `NEW` | `~+40` | `read_or_create_key(path, generate)`: atomic 0600 create, or read. |
| `apps/server/src/rag_server/infrastructure/sqlite_files.py` | `NEW` | `~+30` | Moved `restrict_database_permissions` and the 0700/0600 modes. |
| `apps/server/src/rag_server/infrastructure/connections/sqlite/connection_store.py` | `EDIT` | `~+3 −20` | Imports the moved helper instead of its private copy. |
| `apps/server/src/rag_server/infrastructure/auth/__init__.py` | `NEW` | `+0` | Package marker. |
| `apps/server/src/rag_server/infrastructure/auth/schemas.py` | `NEW` | `~+30` | `StoredAdminAccount`, `SessionClaims`, `IssuedSessionToken`. |
| `apps/server/src/rag_server/infrastructure/auth/errors.py` | `NEW` | `~+35` | `AdminAccountStoreError`, `AdminAccountExistsError`, `InvalidSessionTokenError`. |
| `apps/server/src/rag_server/infrastructure/auth/base.py` | `NEW` | `~+60` | `AdminAccountStore` ABC with `@final` public methods. |
| `apps/server/src/rag_server/infrastructure/auth/sqlite/schema.sql` | `NEW` | `+9` | `CREATE TABLE IF NOT EXISTS admin_account`. |
| `apps/server/src/rag_server/infrastructure/auth/sqlite/admin_account_store.py` | `NEW` | `~+110` | `SQLiteAdminAccountStore` on the providers file. |
| `apps/server/src/rag_server/infrastructure/auth/password_hasher.py` | `NEW` | `~+35` | `BcryptPasswordHasher` (cost 12) and a dummy hash. |
| `apps/server/src/rag_server/infrastructure/auth/session_tokens.py` | `NEW` | `~+65` | `SessionTokenCodec` over PyJWT (HS256). |
| `apps/server/src/rag_server/infrastructure/connections/master_keys.py` | `NEW` | `~+35` | `resolve_master_keys(configured, key_file)`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+15 −3` | One cached `get_secret_cipher()` for both connection services. |
| `.env.example` | `EDIT` | `~+6 −1` | Documents `SESSION_SIGNING_KEY`, `TRUSTED_ORIGINS` and the master key file. |

## Steps

### Unit 1 — `feat(auth): store the admin account and sign session tokens`

- [ ] **1. Add the dependencies.** Run `uv add --package rag-server bcrypt pyjwt`. Do not edit `pyproject.toml` by hand.
    - *Done when* `uv run python -c "import bcrypt, jwt"` exits with code 0.
- [ ] **2. Add the settings.** Add the four fields to `Settings`, as the diff shows.
    - *Done when* `Settings().auth_directory` is `Path("data/auth")`.
- [ ] **3. Add the key file helper.** Create `infrastructure/key_files.py`. Create the parent folder with mode 0700. Create the file with `os.open(path, O_CREAT | O_EXCL | O_WRONLY, 0o600)`. If the file exists, read it.
    - *Done when* two calls on one path return the same bytes, and the file mode is 0600.
- [ ] **4. Move the SQLite permission helper.** Move `_restrict_file_permissions`, `DATABASE_DIRECTORY_MODE`, `DATABASE_FILE_MODE` and `SQLITE_SIDECAR_SUFFIXES` to `infrastructure/sqlite_files.py`. Make the function public as `restrict_database_permissions`.
    - *Done when* `SQLiteConnectionStore` imports the helper and `make test-server` passes.
- [ ] **5. Add the admin account store.** Create the ABC, the schema and `SQLiteAdminAccountStore`. Use the same `database_path` as the connection store.
    - *Done when* a second `create()` raises `AdminAccountExistsError`, and `increment_session_version()` returns the new version.
- [ ] **6. Add the password hasher.** Create `BcryptPasswordHasher` with cost 12. Keep one dummy hash, made once, for unknown usernames.
    - *Done when* `verify(password, hash(password))` is `True`, and a wrong password gives `False`.
- [ ] **7. Add the session token codec.** Create `SessionTokenCodec` over PyJWT with HS256, `iss="ragson"` and `aud="ragson-console"`.
    - *Done when* `read(issue(claims).token)` returns equal claims, and a changed token raises `InvalidSessionTokenError`.

> [!WARNING]
> Do not import `bcrypt` or `jwt` outside `rag_server/infrastructure`. The `vendor-sdks-confined` contract forbids them in `api` and `application`, but it does not list them yet. Add `bcrypt` and `jwt` to its `forbidden_modules` for `rag_server.api` and `rag_server.application`.

### Unit 2 — `feat(connections): generate a local master key when none is set`

- [ ] **8. Resolve the master keys.** Create `resolve_master_keys(configured, key_file)`. With no env keys, return the file key. With env keys, return the env keys, then the file key if the file exists.
    - *Done when* a fresh `data/auth` gets a valid Fernet key file, and env keys stay first in the list.
- [ ] **9. Build the cipher once.** Add `get_secret_cipher()` to `composition.py`. Use it in `get_provider_connection_service()` and `get_infrastructure_connection_service()`.
    - *Done when* a fresh install saves a provider secret from the UI with no `.env` change.
- [ ] **10. Document the settings.** Add `SESSION_SIGNING_KEY`, `TRUSTED_ORIGINS` and a line about `data/auth/secrets-master.key` to the root `.env.example`.
    - *Done when* every new setting has a commented line in `.env.example`.

> [!WARNING]
> Set `auth_directory=tmp_path / "auth"` in `build_harness`. Otherwise a test run creates key files in the `data/` folder of the repository.

> [!WARNING]
> Keep the file key as the last key when the env var is set. `MultiFernet` encrypts with the first key, so the boot rotation in `_prepare_providers` moves the old secrets to the env key.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/config.py`

```diff
--- a/apps/server/src/rag_server/config.py
+++ b/apps/server/src/rag_server/config.py
@@ -46,6 +46,10 @@ class Settings(BaseSettings):
     provider_connections_database_path: Path = Path("./data/providers.sqlite3")
     provider_secrets_master_keys: SecretStr | None = None
     admin_api_token: SecretStr | None = None
+    auth_directory: Path = Path("./data/auth")
+    session_signing_key: SecretStr | None = None
+    session_lifetime_days: int = Field(default=7, ge=1, le=90)
+    trusted_origins: tuple[str, ...] = ("http://localhost:5174", "http://127.0.0.1:5174")
     provider_request_timeout_seconds: float = Field(default=120.0, gt=0)
     provider_max_attempts: int = Field(default=3, ge=1, le=10)
     execution_random_seed: int = 20261016
```

> [!DECISION]
> `trusted_origins` is a fallback for browsers that do not send `Sec-Fetch-Site`. The default lists the Vite dev origins only.

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -104,1 +104,3 @@
-from rag_server.infrastructure.connections.secret_cipher import build_secret_cipher
+from rag_server.infrastructure.connections.master_keys import MASTER_KEY_FILE_NAME, resolve_master_keys
+from rag_server.infrastructure.connections.secret_cipher import SecretCipher, build_secret_cipher
@@ -139,3 +141,14 @@ def get_connection_store() -> ConnectionStore:
 @lru_cache
 def get_connection_store() -> ConnectionStore:
     return SQLiteConnectionStore(database_path=get_settings().provider_connections_database_path)
+
+
+@lru_cache
+def get_secret_cipher() -> SecretCipher | None:
+    settings = get_settings()
+    return build_secret_cipher(
+        resolve_master_keys(
+            configured=settings.provider_secrets_master_keys,
+            key_file=settings.auth_directory / MASTER_KEY_FILE_NAME,
+        )
+    )
@@ -172,1 +185,1 @@ def get_provider_connection_service() -> ProviderConnectionService:
-        cipher=build_secret_cipher(settings.provider_secrets_master_keys),
+        cipher=get_secret_cipher(),
@@ -224,1 +237,1 @@ def get_infrastructure_connection_service() -> InfrastructureConnectionService:
-        cipher=build_secret_cipher(settings.provider_secrets_master_keys),
+        cipher=get_secret_cipher(),
```

### `apps/server/src/rag_server/infrastructure/connections/master_keys.py` (new)

```python
MASTER_KEY_FILE_NAME = "secrets-master.key"


def resolve_master_keys(*, configured: SecretStr | None, key_file: Path) -> SecretStr | None:
    configured_keys = _split_keys(configured)
    try:
        file_key = (
            read_existing_key(key_file)
            if configured_keys
            else read_or_create_key(key_file, generate=Fernet.generate_key)
        )
    except OSError as error:
        logger.warning("master_key_file_unavailable", path=str(key_file), error=str(error))
        file_key = None
    keys = [*configured_keys, *([file_key.decode("ascii")] if file_key else [])]
    return SecretStr(MASTER_KEY_SEPARATOR.join(keys)) if keys else None
```

### `apps/server/src/rag_server/infrastructure/auth/sqlite/schema.sql` (new)

```sql
CREATE TABLE IF NOT EXISTS admin_account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    session_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

> [!DECISION]
> `CHECK (id = 1)` with `PRIMARY KEY` makes the claim atomic. A second insert fails with `sqlite3.IntegrityError`, which the store turns into `AdminAccountExistsError`.

### `apps/server/src/rag_server/infrastructure/auth/base.py` (new)

```python
class AdminAccountStore(ABC):
    @final
    def get(self) -> StoredAdminAccount | None: ...
    @final
    def create(self, account: StoredAdminAccount) -> None: ...      # AdminAccountExistsError
    @final
    def update_password(self, *, password_hash: str, updated_at: datetime) -> int: ...  # new version
    @final
    def increment_session_version(self) -> int: ...                # new version

    @abstractmethod
    def _get(self) -> StoredAdminAccount | None: ...
    @abstractmethod
    def _create(self, account: StoredAdminAccount) -> None: ...
    @abstractmethod
    def _update_password(self, *, password_hash: str, updated_at: datetime) -> int: ...
    @abstractmethod
    def _increment_session_version(self) -> int: ...
```

> [!DECISION]
> `update_password` sets the hash and increments `session_version` in one statement: `UPDATE admin_account SET password_hash = :hash, session_version = session_version + 1, updated_at = :at WHERE id = 1 RETURNING session_version`. A password change then signs out every other browser.

### `apps/server/src/rag_server/infrastructure/auth/session_tokens.py` (new)

```python
SESSION_TOKEN_ALGORITHM = "HS256"
SESSION_TOKEN_ISSUER = "ragson"
SESSION_TOKEN_AUDIENCE = "ragson-console"


class SessionTokenCodec:
    def __init__(self, *, signing_key: bytes, lifetime: timedelta) -> None: ...

    def issue(self, *, username: str, session_version: int, now: datetime) -> IssuedSessionToken:
        expires_at = now + self._lifetime
        token = jwt.encode(
            {"sub": username, "ver": session_version, "iat": now, "exp": expires_at,
             "iss": SESSION_TOKEN_ISSUER, "aud": SESSION_TOKEN_AUDIENCE},
            self._signing_key,
            algorithm=SESSION_TOKEN_ALGORITHM,
        )
        return IssuedSessionToken(username=username, token=token, expires_at=expires_at)

    def read(self, token: str) -> SessionClaims:
        try:
            payload = jwt.decode(
                token, self._signing_key, algorithms=[SESSION_TOKEN_ALGORITHM],
                audience=SESSION_TOKEN_AUDIENCE, issuer=SESSION_TOKEN_ISSUER,
                options={"require": ["sub", "ver", "iat", "exp"]},
            )
        except jwt.PyJWTError as error:
            raise InvalidSessionTokenError(str(error)) from error
        return SessionClaims.from_payload(payload)
```

> [!WARNING]
> Always pass `algorithms=[...]` to `jwt.decode`. Without it, a token can choose its own algorithm.

## Contracts

```python
class StoredAdminAccount(FrozenModel):
    username: str
    password_hash: str
    session_version: int
    created_at: datetime
    updated_at: datetime


class SessionClaims(FrozenModel):
    username: str
    session_version: int
    issued_at: datetime
    expires_at: datetime


class IssuedSessionToken(FrozenModel):
    username: str
    token: str
    expires_at: datetime


class BcryptPasswordHasher:
    def hash(self, password: str) -> str: ...
    def verify(self, password: str, password_hash: str) -> bool: ...
    def verify_dummy(self, password: str) -> None: ...   # same cost, result discarded


SESSION_SIGNING_KEY_FILE_NAME = "session-signing.key"
def read_or_create_key(path: Path, *, generate: Callable[[], bytes]) -> bytes: ...
```
