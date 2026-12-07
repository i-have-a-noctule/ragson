# Admin login for the local console (CER-72)

> "A local-first app with no password is a party. Everyone who can find the port is invited, and they all get the admin wristband."
> - El Barto

## Overview

**Request**: Add a login with a configured admin user and a password. Use ARTEX and PentAGI as models for the first-run step, the password storage and the session handling. The app is local first, and it can prepare some infrastructure by default.

**Created**: 2026-12-06

## What

- On the first boot with no admin, the server prints a one-time **setup token** to the console.
- The `/setup` screen asks for the setup token, a username and a password. The first valid claim creates the admin. The setup token then stops working.
- The `/sign-in` screen asks for the username and the password. A correct pair sets a **signed JWT in an HttpOnly cookie**. The cookie is valid for 7 days, and the server renews it while the admin uses the console.
- Every API route needs a session or the `ADMIN_API_TOKEN` bearer header. `/health` and `/auth/*` stay public.
- The top bar gets an account menu: the username, **Change password** (its own screen) and **Sign out**.
- Sign out and a password change increment a `session_version`. All older cookies then fail.
- `make admin-reset-password` sets a new password from the terminal and signs out every browser. The server does not need a restart.
- When `PROVIDER_SECRETS_MASTER_KEYS` is not set, the server generates a local master key file. UI secrets then work with no `.env` edit.

## Why

- Today, any process or person that reaches port 8000 or 5174 can read and change all data.
- The only credential is `ADMIN_API_TOKEN`. The Vite proxy adds it to every request, so every browser is admin.
- Without `ADMIN_API_TOKEN`, the Models and Storage screens are read-only. Without `PROVIDER_SECRETS_MASTER_KEYS`, the UI cannot save secrets. A new user must edit `.env` twice before the console is useful.

## Impact

- **Server.** A new `auth` slice in `infrastructure`, `application` and `api`. A global guard in `create_app`. Two new dependencies: `bcrypt` and `pyjwt`.
- **Storage.** A new `admin_account` table in `data/providers.sqlite3`. Two new key files in `data/auth/` with mode 0600.
- **Frontend.** A new `auth` feature, three new routes, a root route guard, a shell bypass for the standalone screens, and an account menu.
- **Removed.** The token injection in the Vite proxy, the `admin_only` route dependencies, and the read-only mode that depends on `admin_token_configured`.
- **Kept.** `ADMIN_API_TOKEN` stays as the credential for scripts. The guard accepts it as a bearer header.

## Flow

```mermaid
sequenceDiagram
    participant Op as Operator
    participant UI as Console (Vite :5174)
    participant API as rag_server (:8000)
    participant DB as providers.sqlite3

    Note over API: Boot with no admin row
    API->>Op: Console banner with the setup token
    Op->>UI: Open /
    UI->>API: GET /auth/session
    API-->>UI: setup_required = true
    UI->>UI: Redirect to /setup
    Op->>UI: Setup token, username, password
    UI->>API: POST /auth/setup
    API->>DB: INSERT admin_account (id = 1, bcrypt hash)
    API-->>UI: 201 + Set-Cookie ragson_session (JWT, HttpOnly)
    UI->>API: GET /experiments (cookie)
    API->>DB: Read session_version
    API-->>UI: 200
```

```mermaid
flowchart LR
    R[Request] --> P{Public path?<br/>/health, /auth/*}
    P -- yes --> OK[Route]
    P -- no --> B{Bearer header?}
    B -- matches ADMIN_API_TOKEN --> OK
    B -- wrong --> X401[401]
    B -- none --> C{Session cookie valid<br/>and version current?}
    C -- no --> X401
    C -- yes --> M{Unsafe method?}
    M -- yes --> O{Same origin?}
    O -- no --> X403[403]
    O -- yes --> OK
    M -- no --> OK
```

## Watch out

> [!WARNING]
> Remove the token injection from `vite.config.ts` in the same change as the sign-in screen. The injected bearer header passes the guard, so the login has no effect while it stays.

> [!WARNING]
> Do not compare `Origin` with the `Host` header. The Vite proxy sets `changeOrigin: true`, so `Host` is `localhost:8000` while `Origin` is `http://localhost:5174`. Use `Sec-Fetch-Site` first, then the `trusted_origins` setting.

> [!WARNING]
> Keep the auth store out of the app database. The app database can be down or in a switch. The admin must still sign in to repair it.

> [!WARNING]
> Every existing server test calls routes without a session. Override `require_admin` in `install_app_overrides` in the same unit that adds the global guard, or the suite fails.
