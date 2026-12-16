---
title: Admin account
description: The admin session, the setup link, a forgotten password and where the keys are kept.
---

The console and the API require an admin session. Only `/health` and `/auth/*` are public. There is a single admin account.

## Create the first user

1. Start the project with `make up` or `make dev`.
2. If there is no admin yet, the terminal prints a setup link when Ragson is ready:

   ```text
   No admin yet. Open this link to create it:

     http://localhost:8080/setup#token=7c1e0b9a4f2d4e61a3b8c5d7e9f01234
   ```

3. Open the link. With `make dev`, its port is 5174.
4. Choose a username and a password, and press **Create admin account**:
   - Username: 3 to 64 letters, digits, dots, hyphens or underscores.
   - Password: 12 to 72 characters (72 bytes in UTF-8; an accented letter counts as two).
5. The console creates the admin, signs you in and shows how to connect a coding agent.

You can also create the admin in the terminal, which needs [uv](https://docs.astral.sh/uv/):
`uv run --project apps/cli ragson setup`. With `make dev`, add `--web-url http://localhost:5174`.

About the setup link:

- The part after `#token=` is the setup token. It proves that you can read the terminal of the
  server, so a person who only reaches the port cannot create the admin first. The browser never
  sends it in an address, and the console removes it from the address bar.
- It works only once. The server prints the link in its output, and keeps a copy of the token in
  `data/auth/setup-token` (mode 0600) until the admin is created.
- Every server restart, and every `--reload` when you save code, prints a new link and
  invalidates the previous one. If `/setup` says "This setup link no longer works", open the last
  link in the terminal. After `make up`, `make logs` shows it again.
- If you open the console without the link, `/setup` has a field where you can paste it.
- Use a single uvicorn worker (no `--workers`) until the admin is created: each worker
  prints its own link.

## Sign in and sign out

- `/sign-in` asks for the username and the password. The session is an HttpOnly cookie valid for 7 days that
  the server renews while you use the console. If a session expires, the console goes back to
  `/sign-in` and, after you sign in, returns you to the screen where you were.
- The account row is at the foot of the sidebar (initial, username and ⋮). Its menu has:
  - **Change password**: opens `/account/password`. This browser keeps its session and
    the other browsers lose it.
  - **Sign out**: ends the session in every browser.

## Forgotten password

Run from the repository root:

```bash
make admin-reset-password
```

The command asks for the new password twice (without showing it), saves it and ends the session in
every browser. There is no need to restart the server. Never pass the password as an
argument or as an environment variable.

## Where it is stored

| File | Contents |
|---|---|
| `data/providers.sqlite3` | Table `admin_account`: username, bcrypt hash of the password and session version |
| `data/auth/session-signing.key` | Key that signs the session cookies (created on first start, mode 0600) |
| `data/auth/secrets-master.key` | Key that encrypts the secrets saved from the UI, if `PROVIDER_SECRETS_MASTER_KEYS` is empty |

Back up `data/providers.sqlite3` and `data/auth/` together. If you delete `session-signing.key`,
every session ends. If you delete `secrets-master.key` without
`PROVIDER_SECRETS_MASTER_KEYS`, the secrets saved from the UI can no longer be read.

## Scripts and optional variables

- To call the API from a script, set `ADMIN_API_TOKEN` in `.env` and send
  `Authorization: Bearer <token>`. The Vite proxy no longer adds any token.

  ```bash
  curl -H "Authorization: Bearer $ADMIN_API_TOKEN" http://localhost:8000/experiments
  ```

- `SESSION_SIGNING_KEY` replaces the `session-signing.key` file.
- `SESSION_LIFETIME_DAYS` changes the length of the remembered session (7 by default).
- `SESSION_UNREMEMBERED_HOURS` changes the length of the session without "Remember this device"
  (24 by default, from 1 to 168). That session lives in a browser cookie and is not renewed.
- `TRUSTED_ORIGINS` (JSON list) adds origins accepted for writes when the browser does not
  send `Sec-Fetch-Site`. By default: `http://localhost:5174` and `http://127.0.0.1:5174`.
- `AUTH_DIRECTORY` changes the folder of the keys (`./data/auth` by default).

