# Server session

| | |
|---|---|
| **What changes** | The server issues a remembered session or a 24-hour browser session, from one flag on sign-in and setup. |
| **Who notices** | The admin who signs in. Scripts with `ADMIN_API_TOKEN` see no change. |
| **Files** | 0 new · 9 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** Every sign-in gets a persistent cookie and a 7-day token. The token renews after 24 hours of age, so the session never ends while in use.

**Proposed.** `remember_device: true` keeps that behaviour. `remember_device: false` gives a 24-hour token in a browser-session cookie that never renews.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+1 −0` | Add `session_unremembered_hours`. |
| `apps/server/src/rag_server/infrastructure/auth/schemas.py` | `EDIT` | `~+4 −0` | Add `remember_device` to `SessionClaims` and `IssuedSessionToken`, and `rem` to `SessionTokenPayload`. |
| `apps/server/src/rag_server/infrastructure/auth/session_tokens.py` | `EDIT` | `+15 −4` | Two lifetimes. `issue` takes `remember_device` and writes `rem`. `read` returns it. |
| `apps/server/src/rag_server/application/auth/schemas.py` | `EDIT` | `~+2 −0` | Add `remember_device` to `AdminCredentials` and `AdminSession`. |
| `apps/server/src/rag_server/application/auth/service.py` | `EDIT` | `+21 −5` | Pass the flag to every `issue`. Renew only remembered sessions. Expose `remember_device_days`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+2 −1` | Build the codec with both lifetimes. |
| `apps/server/src/rag_server/api/auth/schemas.py` | `EDIT` | `~+3 −0` | Add `remember_device` to the bodies and `remember_device_days` to the response. |
| `apps/server/src/rag_server/api/auth/cookies.py` | `EDIT` | `+5 −3` | Omit `max_age` and `expires` for a session that is not remembered. |
| `apps/server/src/rag_server/api/auth/router.py` | `EDIT` | `~+12 −8` | Read the flag from the bodies. Report the days. Keep the mode on password change. |

## Steps

### Unit 1 — `feat(auth): let sign-in choose a remembered or a browser session`

- [x] **1. Add the setting.** Add `session_unremembered_hours: int = Field(default=24, ge=1, le=168)` next to `session_lifetime_days`.
    - *Done when* `Settings().session_unremembered_hours == 24`.
- [x] **2. Carry the flag in the token.** Give the codec a remembered and an unremembered lifetime. Write and read the `rem` claim.
    - *Done when* a token issued with `remember_device=False` reads back `remember_device=False` and expires after 24 hours.
- [x] **3. Thread the flag through the service.** Read the flag from `AdminCredentials` in `set_up` and `sign_in`. Read it from the session in `renew` and `change_password`.
    - *Done when* `sign_in` with `remember_device=False` returns an `IssuedSessionToken` with `remember_device=False`.
- [x] **4. Renew only remembered sessions.** Set `needs_renewal` to `remember_device and session_age >= SESSION_RENEWAL_AGE`.
    - *Done when* a 23-hour-old unremembered session has `needs_renewal=False` and expires at 24 hours.
- [x] **5. Write a browser-session cookie.** In `set_session_cookie`, pass `max_age` and `expires` only when `issued.remember_device` is true.
    - *Done when* the `Set-Cookie` header of an unremembered sign-in has no `Max-Age` and no `Expires`.
- [x] **6. Expose the flag on the API.** Add `remember_device: bool = True` to `SignInBody` and `SetupBody`. Add `remember_device_days: int` to `AuthSessionResponse`.
    - *Done when* `GET /auth/session` returns `remember_device_days: 7` with the default settings.

> [!WARNING]
> Keep `rem` out of `REQUIRED_CLAIMS`. A token issued before this change has no `rem`, and it must stay valid.

## Changes

### `apps/server/src/rag_server/infrastructure/auth/session_tokens.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/auth/session_tokens.py
+++ b/apps/server/src/rag_server/infrastructure/auth/session_tokens.py
@@ -21,20 +21,27 @@ class SessionTokenCodec:
 class SessionTokenCodec:
-    def __init__(self, *, signing_key: bytes, lifetime: timedelta) -> None:
+    def __init__(
+        self, *, signing_key: bytes, remembered_lifetime: timedelta, unremembered_lifetime: timedelta
+    ) -> None:
         self._signing_key = signing_key
-        self._lifetime = lifetime
+        self._remembered_lifetime = remembered_lifetime
+        self._unremembered_lifetime = unremembered_lifetime
+
+    @property
+    def remembered_lifetime(self) -> timedelta:
+        return self._remembered_lifetime
 
-    def issue(self, *, username: str, session_version: int, now: datetime) -> IssuedSessionToken:
-        expires_at = now + self._lifetime
+    def issue(
+        self, *, username: str, session_version: int, remember_device: bool, now: datetime
+    ) -> IssuedSessionToken:
+        expires_at = now + (self._remembered_lifetime if remember_device else self._unremembered_lifetime)
         token = jwt.encode(
             {
                 "sub": username,
                 "ver": session_version,
+                "rem": remember_device,
                 "iat": now,
@@ -55,5 +62,6 @@ class SessionTokenCodec:
         return SessionClaims(
             username=payload.sub,
             session_version=payload.ver,
+            remember_device=payload.rem,
             issued_at=datetime.fromtimestamp(payload.iat, UTC),
```

> [!DECISION]
> `SessionTokenPayload.rem: bool = True`. A missing claim means "remembered", which is the behaviour of every token issued today.

### `apps/server/src/rag_server/application/auth/service.py`

```diff
--- a/apps/server/src/rag_server/application/auth/service.py
+++ b/apps/server/src/rag_server/application/auth/service.py
@@ -48,0 +48,4 @@ class AdminAuthService:
+    @property
+    def remember_device_days(self) -> int:
+        return self._tokens.remembered_lifetime.days
+
@@ -83,3 +87,6 @@ def set_up
         return self._tokens.issue(
-            username=account.username, session_version=account.session_version, now=now
+            username=account.username,
+            session_version=account.session_version,
+            remember_device=credentials.remember_device,
+            now=now,
         )
@@ -95,3 +102,6 @@ def sign_in
         return self._tokens.issue(
-            username=account.username, session_version=account.session_version, now=self._clock()
+            username=account.username,
+            session_version=account.session_version,
+            remember_device=credentials.remember_device,
+            now=self._clock(),
         )
@@ -105,3 +115,6 @@ def renew
-            username=session.username, session_version=session.session_version, now=self._clock()
+            username=session.username,
+            session_version=session.session_version,
+            remember_device=session.remember_device,
+            now=self._clock(),
@@ -113,1 +126,3 @@ def change_password
-    def change_password(self, change: PasswordChange) -> IssuedSessionToken:
+    def change_password(
+        self, change: PasswordChange, *, remember_device: bool
+    ) -> IssuedSessionToken:
@@ -154,4 +168,5 @@ def _session_for
         return AdminSession(
             username=claims.username,
             session_version=claims.session_version,
-            needs_renewal=session_age >= SESSION_RENEWAL_AGE,
+            remember_device=claims.remember_device,
+            needs_renewal=claims.remember_device and session_age >= SESSION_RENEWAL_AGE,
         )
```

> [!DECISION]
> The `change_password` token takes `remember_device` from the current session. A password change does not silently turn a short session into a long one.

### `apps/server/src/rag_server/api/auth/cookies.py`

```diff
--- a/apps/server/src/rag_server/api/auth/cookies.py
+++ b/apps/server/src/rag_server/api/auth/cookies.py
@@ -13,12 +13,14 @@ def set_session_cookie
 def set_session_cookie(response: Response, request: Request, issued: IssuedSessionToken) -> None:
-    seconds_until_expiry = int((issued.expires_at - datetime.now(UTC)).total_seconds())
+    lifetime = {}
+    if issued.remember_device:
+        seconds_until_expiry = int((issued.expires_at - datetime.now(UTC)).total_seconds())
+        lifetime = {"max_age": max(seconds_until_expiry, 0), "expires": issued.expires_at}
     response.set_cookie(
         SESSION_COOKIE_NAME,
         issued.token,
-        max_age=max(seconds_until_expiry, 0),
-        expires=issued.expires_at,
+        **lifetime,
         path=SESSION_COOKIE_PATH,
```

> [!NOTE]
> The `**lifetime` dict is a sketch. If pyright strict refuses it, use two `set_cookie` calls behind one `if`, or pass `None` for both arguments. Starlette omits an attribute whose value is `None`.

### Other edits (pseudocode)

1. `infrastructure/auth/schemas.py`: add `remember_device: bool` to `SessionClaims` and `IssuedSessionToken`. Add `rem: bool = True` to `SessionTokenPayload`.
2. `application/auth/schemas.py`: add `remember_device: bool` to `AdminCredentials` and to `AdminSession`.
3. `composition.py`: build the codec with `remembered_lifetime=timedelta(days=settings.session_lifetime_days)` and `unremembered_lifetime=timedelta(hours=settings.session_unremembered_hours)`.
4. `api/auth/router.py`:
    1. `_session_response(state, remember_device_days)` and `_signed_in_response(username, remember_device_days)` fill the new field from `auth.remember_device_days`.
    2. `set_up_admin` and `sign_in` build `AdminCredentials(..., remember_device=body.remember_device)`.
    3. `change_password` calls `auth.change_password(change, remember_device=session.remember_device)`.

## Contracts

```python
# api/auth/schemas.py — consumed by the web module through pnpm generate:api
class SetupBody(FrozenModel):
    setup_token: SecretStr
    username: str
    password: SecretStr
    remember_device: bool = True

class SignInBody(FrozenModel):
    username: str
    password: SecretStr
    remember_device: bool = True

class AuthSessionResponse(FrozenModel):
    setup_required: bool
    signed_in: bool
    username: str | None
    remember_device_days: int
```
