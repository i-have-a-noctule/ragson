---
title: Admin account
description: The admin session, the setup link, a forgotten password and where the keys are kept.
---

The console and the API require an admin session. Only `/health` and `/auth/*` are public. There is a single admin account.

## Create the first user

1. Start Ragson with `docker compose up`.
2. If there is no admin yet, the terminal prints a setup link when Ragson is ready:

   ```text
   Open this link to create the admin:

   http://localhost:8080/setup#token=7c1e0b9a4f2d4e61a3b8c5d7e9f01234
   ```

3. Open the link.
4. Choose a username and a password, and press **Create admin account**:
   - Username: 3 to 64 letters, digits, dots, hyphens or underscores.
   - Password: 8 to 72 characters (72 bytes in UTF-8; an accented letter counts as two).
5. The console creates the admin, signs you in and shows how to connect a coding agent.

About the setup link:

- The part after `#token=` is the setup token. It proves that you can read the terminal of the
  server, so a person who only reaches the port cannot create the admin first. The browser never
  sends it in an address, and the console removes it from the address bar.
- It works only once. The server prints the link in its output, and keeps a copy of the token in
  `data/auth/setup-token` (mode 0600) until the admin is created.
- Every restart of the server prints a new link and invalidates the previous one. If `/setup` says
  "This setup link no longer works", run `docker compose logs server` and open the last link that it shows.
- If you open the console without the link, `/setup` has no form: it shows where to find the link.
  A reload keeps the link that you opened, in the same browser tab.

## Sign in and sign out

- `/sign-in` asks for the username and the password. The session is an HttpOnly cookie valid for 7 days that
  the server renews while you use the console. If a session expires, the console goes back to
  `/sign-in` and, after you sign in, returns you to the screen where you were.
- The account row is at the foot of the sidebar (initial, username and ⋮). Its menu has:
  - **Change password**: opens `/account/password`. This browser keeps its session and
    the other browsers lose it.
  - **Sign out**: ends the session in every browser.

## Forgotten password

While Ragson runs, run this from the repository root:

```bash
docker compose exec server python -m ragson_server.admin_cli reset-password
```

The command asks for the new password twice (without showing it), saves it and ends the session in
every browser. There is no need to restart the server. Never pass the password as an
argument or as an environment variable.

## Where it is stored

Ragson keeps its files in the Docker volume `ragson_data`, which the server sees as `/app/data`.
`docker compose down` keeps the volume, and `docker compose down -v` deletes it.

| File | Contents |
|---|---|
| `data/providers.sqlite3` | Table `admin_account`: username, bcrypt hash of the password and session version |
| `data/auth/session-signing.key` | Key that signs the session cookies (created on first start, mode 0600) |
| `data/auth/secrets-master.key` | Key that encrypts the secrets saved from the UI, if `PROVIDER_SECRETS_MASTER_KEYS` is empty |
| `data/auth/chatgpt-host-id` | Name of this installation at OpenAI, created at the first ChatGPT sign-in |

Back up `data/providers.sqlite3` and `data/auth/` together:
`docker compose cp server:/app/data ./ragson-backup` copies every file. If you delete `session-signing.key`,
every session ends. If you delete `secrets-master.key` without
`PROVIDER_SECRETS_MASTER_KEYS`, the secrets saved from the UI can no longer be read.

## Scripts and optional variables

These variables are in group 12 of `.env`. Run `docker compose up` again after a change.

- To call the API from a script, set `ADMIN_API_TOKEN` to a long random text and send
  `Authorization: Bearer <token>`. Without it, Ragson creates its own internal token.

  ```bash
  curl -H "Authorization: Bearer $ADMIN_API_TOKEN" http://localhost:8080/api/experiments
  ```

- `SESSION_SIGNING_KEY` replaces the `session-signing.key` file.
- `SESSION_LIFETIME_DAYS` changes the length of the remembered session (7 by default).
- `SESSION_UNREMEMBERED_HOURS` changes the length of the session without "Remember this device"
  (24 by default, from 1 to 168). That session lives in a browser cookie and is not renewed.

