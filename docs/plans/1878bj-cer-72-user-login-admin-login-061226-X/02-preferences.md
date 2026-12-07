# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏁 First run

**Q:** How does the operator create the admin password on the first run?
**A:** Setup token + /setup.
**Decision:** When no admin row exists, the server makes a one-time setup token and prints it to the console. The `/setup` screen needs the token, a username and a password. An atomic insert lets only the first claim win. This copies ARTEX.
**Rejected:** An open `/setup` lets any local process claim the admin first. A seeded `admin/admin` (PentAGI) leaves a known password on every install.

**Q:** Where does the operator read the setup token?
**A:** Console only.
**Decision:** The token lives only in process memory and in a stderr banner. It never goes to a file or to a structured log. A restart, or a `--reload`, prints a new token.
**Rejected:** A token file adds a secret on disk with no real gain for one operator.

**Q:** Does the first-run setup also prepare other local secrets or defaults?
**A:** Also master key file.
**Decision:** When `PROVIDER_SECRETS_MASTER_KEYS` is not set, the server generates a Fernet key in `data/auth/secrets-master.key` (0600). When the env var is set, the file key stays as a decrypt-only fallback, and the boot rotation moves secrets to the env key.
**Rejected:** A store picker in `/setup` repeats the Storage screens.

### 🪪 Account

**Q:** What identifies the admin account at sign-in?
**A:** Username + password.
**Decision:** `/setup` asks for a username. `/sign-in` asks for the username and the password. There is still one admin row (`id = 1`).
**Rejected:** Password only gives no path to more users later. Email adds a field that the app never uses.

**Q:** Which password hash?
**A:** bcrypt, cost 12.
**Decision:** Add `bcrypt` as a direct dependency of `rag-server`. bcrypt reads at most 72 bytes, so the server refuses longer passwords.
**Rejected:** argon2id through `pwdlib`: the user preferred the hash that ARTEX and PentAGI use.

**Q:** What minimum does the server check on a new password?
**A:** 12 characters.
**Decision:** 12 characters to 72 UTF-8 bytes, with no composition rules. The server and the form check the same limits.
**Rejected:** 8 characters is weak for the one account that controls all data.

### 🗄️ Storage

**Q:** Where do the admin hash and the session state live?
**A:** `providers.sqlite3`.
**Decision:** A new `admin_account` table in the same file as the connection secrets. It is always local SQLite with mode 0600. The login works when the app database is down or in a switch.
**Rejected:** A separate `auth.sqlite3` is one more file to back up. The app database fails while the admin needs to repair it.

### 🍪 Session

**Q:** How does the browser hold the session?
**A:** Signed JWT cookie.
**Decision:** An HS256 JWT in the `ragson_session` cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` on https. Claims: `sub`, `ver`, `iat`, `exp`, `iss`, `aud`. The server checks `ver` against `admin_account.session_version` on each request.
**Rejected:** An opaque token needs a session table. A bearer token in localStorage is open to XSS.

**Q:** How long does a session stay valid?
**A:** 7 days, sliding.
**Decision:** `exp` is 7 days after `iat`. When `iat` is older than 24 hours, the guard sets a new cookie on the response.
**Rejected:** 12 hours fixed and a browser session make the operator sign in too often.

**Q:** Where does the JWT signing key come from?
**A:** Auto file, env override.
**Decision:** On first boot, the server writes 32 random bytes to `data/auth/session-signing.key` (0600). `SESSION_SIGNING_KEY` overrides the file. A deleted file signs out every browser.
**Rejected:** An env-only key adds one more required `.env` edit. A key derived from the master keys ties the login to the secret rotation.

**Q:** What does Sign out do?
**A:** Clear the cookie and increment the version.
**Decision:** Sign out clears the cookie and increments `session_version`. This is "sign out everywhere". A password change and the CLI reset also increment it.
**Rejected:** Clear-only sign out keeps a copied token valid for up to 7 days.

### 🛡️ Protection

**Q:** Which API routes need a session?
**A:** All but `/health` and `/auth/*`.
**Decision:** `create_app` adds `Depends(require_admin)` to every router except `health_router` and `auth_router`. The `admin_only` route lists go away.
**Rejected:** Writes-only leaves all data visible. A protected `/health` breaks `scripts/dev-check.sh` and the health LEDs.

**Q:** Which brute-force and CSRF protections?
**A:** Origin check only.
**Decision:** For unsafe methods with a cookie session, the guard refuses a cross-site request. It reads `Sec-Fetch-Site` first. When that header is absent, it compares `Origin` with `trusted_origins`. Requests with the bearer token skip this check.
**Rejected (by the user):** A per-IP sign-in backoff, server password rules beyond the length, and a 127.0.0.1 bind.

> [!NOTE]
> No rate limit exists. The bcrypt cost of 12 (about 250 ms per check) is the only brake on password guesses. Revisit this when the console is exposed beyond the local machine.

**Q:** What happens to `ADMIN_API_TOKEN`?
**A:** Keep for scripts.
**Decision:** Remove the injection from the Vite proxy and from `apps/web-frontend-ui/.env.example`. The guard accepts a matching bearer header. The `admin_token_configured` read-only mode goes away, because a signed-in admin can always write.
**Rejected:** Removing the token breaks script access. Generated API tokens add a table and a screen.

### 🔑 Recovery and account screens

**Q:** How does the operator recover a forgotten password?
**A:** CLI reset.
**Decision:** `make admin-reset-password` asks twice for a new password, writes the hash and increments `session_version` in one transaction. The running server reads the version on each request, so no restart is necessary.
**Rejected:** Delete-and-setup loses the username. Both commands add surface with no clear need.

**Q:** Where can the signed-in admin change the password?
**A:** Account menu + screen.
**Decision:** An account control in the top bar opens a popover with the username, **Change password** and **Sign out**. Change password goes to `/account/password`, a level 2 screen outside the seven sections, with a `BackLink` to the screen that opened it.
**Rejected:** A dialog from the top bar is cramped for three password fields. CLI only hides a routine task.

### 🤖 Agent decisions (not asked)

- The auth code lives in `rag_server/infrastructure/auth/`, `rag_server/application/auth/` and `rag_server/api/auth/`. The frontend feature is `features/auth`, named after the backend router.
- `bcrypt` and `jwt` imports stay in `infrastructure`. The import contract forbids vendor imports in `api` and `application`.
- `GET /auth/session` is public and always returns `200` with `setup_required`, `signed_in` and `username`. The root route guard reads it.
- A sign-in with an unknown username still runs a bcrypt check against a dummy hash, so the response time does not show which usernames exist.
- A `401` from any query or mutation reloads the page at `/sign-in?redirect=…`, which also clears the query cache. The sign-in and change password mutations handle their own `401` through mutation `meta`.
- The `redirect` search value must be a local path. Any other value falls back to `/experiments`.
- `/setup` and `/sign-in` render without the console shell, so `useConsoleSignals` does not start five list queries before sign-in.
- `get_secret_cipher()` becomes one cached getter. Today `composition.py` builds the cipher twice from the same setting.
