# Auth service and setup token

| | |
|---|---|
| **What changes** | The server prints a one-time setup token on the first boot, and a service runs setup, sign-in, sign-out, renewal and password changes. |
| **Who notices** | The operator: a console banner shows the setup token until the admin exists. |
| **Files** | 6 new · 1 edited · 0 deleted |
| **Depends on** | [Auth storage and key files](../01-auth-storage/spec.md) |

## Today → Proposed

**Today.** The server starts with no account check. Nothing tells the operator how to secure the console.

**Proposed.** With no admin row, the boot prints a banner with a setup token. `AdminAuthService` owns every rule about credentials, sessions and the setup claim.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/auth/__init__.py` | `NEW` | `+0` | Package marker. |
| `apps/server/src/rag_server/application/auth/errors.py` | `NEW` | `~+50` | `AuthError` and its subclasses. |
| `apps/server/src/rag_server/application/auth/schemas.py` | `NEW` | `~+40` | `AdminCredentials`, `PasswordChange`, `AuthState`, `AdminSession`. |
| `apps/server/src/rag_server/application/auth/credential_policy.py` | `NEW` | `~+35` | Username and password limits, mirrored in the frontend. |
| `apps/server/src/rag_server/application/auth/setup_token.py` | `NEW` | `~+40` | `SetupTokenHolder`: issue, match, clear. |
| `apps/server/src/rag_server/application/auth/service.py` | `NEW` | `~+150` | `AdminAuthService`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+39 −0` | Auth getters, `app.state.admin_setup`, and the setup banner in `lifespan`. |

## What the user sees

```text
BEFORE                                   AFTER (first boot, no admin)
INFO  Uvicorn running on :8000           ════════════════════════════════════════════════
INFO  Application startup complete.       Ragson has no admin yet.
                                          Open http://localhost:5174/setup and enter
                                          this setup token:

                                              7c1e0b9a4f2d4e61a3b8c5d7e9f01234

                                          The token works once. A restart prints a new one.
                                         ════════════════════════════════════════════════
                                         INFO  Application startup complete.
Nothing about access.                    The banner shows until the admin exists.
```

## Steps

### Unit 3 — `feat(auth): add the admin auth service and the one-time setup token`

- [ ] **1. Add the errors.** Create `application/auth/errors.py` with the hierarchy in Contracts. Keep fields as attributes and build each message in `__init__`.
    - *Done when* every error in Contracts exists and `str(error)` gives a sentence with no secret.
- [ ] **2. Add the credential policy.** Create `credential_policy.py` with the limits in Contracts. Count the password maximum in UTF-8 bytes, because bcrypt reads at most 72 bytes.
    - *Done when* an 11-character password gives `PasswordPolicyError`, and a 12-character one passes.
- [ ] **3. Add the setup token holder.** Create `SetupTokenHolder` with a `threading.Lock`. `issue()` stores `secrets.token_hex(16)`. `matches(token)` uses `hmac.compare_digest`. `clear()` removes the token.
    - *Done when* `matches` is `False` after `clear()` and before `issue()`.
- [ ] **4. Add the service.** Create `AdminAuthService` with the methods in Contracts. Follow the order in the callstack below for `set_up` and `sign_in`.
    - *Done when* setup, sign-in, renewal, sign-out and a password change work against a temporary `SQLiteAdminAccountStore`.
- [ ] **5. Wire the service.** Add the getters to `composition.py`. Put a `SetupTokenHolder` on `app.state.admin_setup` in `lifespan`.
    - *Done when* `get_admin_auth_service()` returns one cached instance.
- [ ] **6. Print the setup banner.** After `_prepare_infrastructure`, call `_announce_admin_setup(app)`. Write the banner to `sys.stderr`. Log `admin_setup_required` without the token.
    - *Done when* a boot with an empty `admin_account` shows the banner, and a boot with an admin does not.

> [!WARNING]
> Never send the setup token through `logger`. The production log format is JSON and can go to a file. The banner goes to `sys.stderr` only.

> [!WARNING]
> Do not treat a store read failure as "no admin". If `store.get()` raises, `state()` raises too, and the API answers 503. Otherwise a broken store reopens `/setup`, as in the ARTEX bug.

> [!NOTE]
> `uvicorn --reload` runs `lifespan` again after each code change. Each reload prints a new token, and the old one stops working.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/auth/service.py` (new)

```callstack [POST /auth/setup → AdminAuthService.set_up]
 set_up(setup_token=holder, claimed_token, credentials)
 ├── check_credentials(credentials)              # UsernamePolicyError / PasswordPolicyError
 ├── store.get() is not None                     # SetupAlreadyCompletedError
 ├── holder.matches(claimed_token)               # InvalidSetupTokenError
 ├── password_hash = hasher.hash(password)       # bcrypt cost 12, about 250 ms
 ├── store.create(StoredAdminAccount(version=1)) # AdminAccountExistsError → SetupAlreadyCompletedError
 ├── holder.clear()
 └── return tokens.issue(username, version=1, now)
```

```callstack [POST /auth/sign-in → AdminAuthService.sign_in]
 sign_in(credentials)
 ├── account = store.get()                       # None → AdminNotSetUpError
 ├── if account.username != credentials.username:
 │   ├── hasher.verify_dummy(password)           # same cost, hides unknown usernames
 │   └── raise InvalidCredentialsError
 ├── hasher.verify(password, account.password_hash)  # False → InvalidCredentialsError
 └── return tokens.issue(account.username, account.session_version, now)
```

```python
SESSION_RENEWAL_AGE = timedelta(hours=24)


class AdminAuthService:
    def __init__(
        self,
        *,
        store: AdminAccountStore,
        hasher: BcryptPasswordHasher,
        tokens: SessionTokenCodec,
        clock: Callable[[], datetime] = utc_now,
    ) -> None: ...

    def state(self, session_token: str | None) -> AuthState:
        account = self._store.get()
        if account is None:
            return AuthState(setup_required=True, username=None)
        session = self._session_or_none(session_token, account)
        return AuthState(setup_required=False, username=session.username if session else None)

    def authenticate(self, session_token: str) -> AdminSession:
        account = self._store.get()
        if account is None:
            raise SessionRejectedError("no admin account")
        try:
            claims = self._tokens.read(session_token)
        except InvalidSessionTokenError as error:
            raise SessionRejectedError("invalid or expired session") from error
        if claims.username != account.username or claims.session_version != account.session_version:
            raise SessionRejectedError("session was signed out")
        return AdminSession(
            username=claims.username,
            session_version=claims.session_version,
            needs_renewal=self._clock() - claims.issued_at >= SESSION_RENEWAL_AGE,
        )

    def change_password(self, session: AdminSession, change: PasswordChange) -> IssuedSessionToken:
        account = self._required_account()
        if not self._hasher.verify(change.current_password, account.password_hash):
            raise WrongCurrentPasswordError()
        check_password(change.new_password)
        version = self._store.update_password(
            password_hash=self._hasher.hash(change.new_password), updated_at=self._clock()
        )
        return self._tokens.issue(username=account.username, session_version=version, now=self._clock())
```

> [!DECISION]
> `authenticate` reads the admin row on each request. The read is one indexed SQLite row, and it lets the CLI reset take effect with no restart.

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -152,0 +153,34 @@ def get_secret_cipher() -> SecretCipher | None:
+
+
+@lru_cache
+def get_admin_auth_service() -> AdminAuthService:
+    settings = get_settings()
+    return AdminAuthService(
+        store=SQLiteAdminAccountStore(database_path=settings.provider_connections_database_path),
+        hasher=BcryptPasswordHasher(),
+        tokens=SessionTokenCodec(
+            signing_key=_session_signing_key(settings),
+            lifetime=timedelta(days=settings.session_lifetime_days),
+        ),
+    )
+
+
+def _session_signing_key(settings: Settings) -> bytes:
+    if settings.session_signing_key is not None:
+        return settings.session_signing_key.get_secret_value().encode("utf-8")
+    return read_or_create_key(
+        settings.auth_directory / SESSION_SIGNING_KEY_FILE_NAME,
+        generate=lambda: secrets.token_bytes(SESSION_SIGNING_KEY_BYTES),
+    )
+
+
+def get_admin_setup(request: Request) -> SetupTokenHolder:
+    return request.app.state.admin_setup
+
+
+def _announce_admin_setup(app: FastAPI) -> None:
+    if not overridden_provider(app, get_admin_auth_service)().state(None).setup_required:
+        return
+    setup_token = app.state.admin_setup.issue()
+    sys.stderr.write(setup_banner(setup_token))
+    logger.warning("admin_setup_required", setup_path=SETUP_PATH)
@@ -683,0 +717,5 @@ async def lifespan(app: FastAPI) -> AsyncIterator[None]:
+    app.state.admin_setup = SetupTokenHolder()
+    try:
+        _announce_admin_setup(app)
+    except AdminAccountStoreError:
+        logger.exception("admin_setup_check_failed")
```

> [!DECISION]
> `setup_banner(token)` lives in `application/auth/setup_token.py`, next to the holder. It is pure text, so `composition.py` only writes it.

## Contracts

```python
# application/auth/credential_policy.py
PASSWORD_MINIMUM_CHARACTERS = 12
PASSWORD_MAXIMUM_BYTES = 72          # bcrypt input limit
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9._-]{3,64}$")
def check_password(password: str) -> None: ...   # PasswordPolicyError
def check_username(username: str) -> None: ...   # UsernamePolicyError


# application/auth/errors.py
class AuthError(Exception): ...
class SetupAlreadyCompletedError(AuthError): ...  # 409
class InvalidSetupTokenError(AuthError): ...      # 403
class AdminNotSetUpError(AuthError): ...          # 409
class InvalidCredentialsError(AuthError): ...     # 401, "wrong username or password"
class WrongCurrentPasswordError(AuthError): ...   # 403
class SessionRejectedError(AuthError): ...        # 401
class CredentialPolicyError(AuthError): ...       # 422
class PasswordPolicyError(CredentialPolicyError): ...
class UsernamePolicyError(CredentialPolicyError): ...


# application/auth/schemas.py
class AdminCredentials(FrozenModel):
    username: str
    password: SecretStr

class PasswordChange(FrozenModel):
    current_password: SecretStr
    new_password: SecretStr

class AuthState(FrozenModel):
    setup_required: bool
    username: str | None        # None: not signed in

class AdminSession(FrozenModel):
    username: str
    session_version: int
    needs_renewal: bool


# application/auth/service.py
class AdminAuthService:
    def state(self, session_token: str | None) -> AuthState: ...
    def set_up(self, *, setup_token: SetupTokenHolder, claimed_token: str,
               credentials: AdminCredentials) -> IssuedSessionToken: ...
    def sign_in(self, credentials: AdminCredentials) -> IssuedSessionToken: ...
    def authenticate(self, session_token: str) -> AdminSession: ...
    def renew(self, session: AdminSession) -> IssuedSessionToken: ...
    def sign_out(self, session: AdminSession) -> None: ...          # increments session_version
    def change_password(self, session: AdminSession, change: PasswordChange) -> IssuedSessionToken: ...
    def reset_password(self, new_password: SecretStr) -> str: ...    # returns the username


# composition.py
def get_admin_auth_service() -> AdminAuthService: ...
def get_admin_setup(request: Request) -> SetupTokenHolder: ...
```
