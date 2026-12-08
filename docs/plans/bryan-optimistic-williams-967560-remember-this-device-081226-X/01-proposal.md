# Remember this device (CER-83)

> "A checkbox that decides how long you trust a laptop you already left open on the train."
> - El Barto

## Overview

**Request**: Plan the "Remember this device" checkbox (Gitea pattern). The sign-in form gets one checkbox. If you do not select it, you get a browser-session cookie and a short token. If you select it, you get today's persistent cookie for `SESSION_LIFETIME_DAYS`.

**Created**: 2026-12-08

## What

- The sign-in form and the setup form get one checkbox: "Remember this device for N days". It starts selected.
- Selected: the server issues today's token and persistent cookie. The token lasts `SESSION_LIFETIME_DAYS` and renews after 24 hours of age.
- Not selected: the server issues a 24-hour token in a browser-session cookie. This token never renews.
- The session token carries the choice in a new `rem` claim, so renewal and password change keep the mode.
- `GET /auth/session` and the sign-in responses report `remember_device_days`, so the label shows the real number of days.

## Why

Today every sign-in stays active without an end while the console is in use. A user on a shared or borrowed computer cannot ask for a short session. Gitea, Synology and Home Assistant give this choice on the sign-in form.

## Impact

- Server: the auth token codec, the auth service, the cookie helper, the auth router and one new setting.
- Web: the generated API types, the sign-in page and the setup page.
- No database change. No migration. Sign out still ends every session through `session_version`.

## Flow

```mermaid
flowchart LR
  F[Sign-in form] -->|remember_device| R[POST /auth/sign-in]
  R --> S[AdminAuthService]
  S --> C[SessionTokenCodec]
  C -->|rem = true| P[JWT, SESSION_LIFETIME_DAYS<br/>persistent cookie, renews]
  C -->|rem = false| B[JWT, 24 h<br/>browser-session cookie, no renewal]
```

## Watch out

> [!WARNING]
> Read a token without a `rem` claim as remembered. Tokens issued before the upgrade then keep working, and nobody is signed out.

> [!WARNING]
> Do not rely on the cookie alone for a short session. Chrome and Edge restore session cookies after a restart, so the 24-hour `exp` is the real limit.
