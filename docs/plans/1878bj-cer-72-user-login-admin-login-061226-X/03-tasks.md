# Implementation Tasks

## Task Breakdown

### [Auth storage and key files](04-implementation/01-auth-storage/spec.md)
- [x] 1. Add the dependencies.
- [x] 2. Add the settings.
- [x] 3. Add the key file helper.
- [x] 4. Move the SQLite permission helper.
- [x] 5. Add the admin account store.
- [x] 6. Add the password hasher.
- [x] 7. Add the session token codec.
- [x] **Commit.** `feat(auth): store the admin account and sign session tokens` ← after steps 1-7
- [x] 8. Resolve the master keys.
- [x] 9. Build the cipher once.
- [x] 10. Document the settings.
- [x] **Commit.** `feat(connections): generate a local master key when none is set` ← after steps 8-10

### [Auth service and setup token](04-implementation/02-auth-service/spec.md)
- [x] 1. Add the errors.
- [x] 2. Add the credential policy.
- [x] 3. Add the setup token holder.
- [x] 4. Add the service.
- [x] 5. Wire the service.
- [x] 6. Print the setup banner.
- [x] **Commit.** `feat(auth): add the admin auth service and the one-time setup token` ← after steps 1-6

### [Auth API and the global guard](04-implementation/03-auth-api/spec.md)
- [x] 1. Add the schemas.
- [x] 2. Add the cookie helpers.
- [x] 3. Add the origin check.
- [x] 4. Add the dependencies.
- [x] 5. Add the router.
- [x] 6. Include the router.
- [x] **Commit.** `feat(auth): add the auth routes with a signed session cookie` ← after steps 1-6
- [x] 7. Guard the console routers.
- [x] 8. Remove the old write guard.
- [x] 9. Keep the server suite green.
- [x] 10. Regenerate the API types.
- [x] **Commit.** `feat(auth): require a session on every console route` ← after steps 7-10

### [Admin password reset command](04-implementation/04-admin-cli/spec.md)
- [x] 1. Add the command module.
- [x] 2. Reset through the service.
- [x] 3. Handle the failures.
- [x] 4. Add the Makefile target.
- [x] 5. Place the module in the layer contract.
- [x] **Commit.** `feat(auth): add a command that resets the admin password` ← after steps 1-5

### [Web setup, sign-in and account menu](04-implementation/05-web-sign-in/spec.md)
- [x] 1. Add the feature data layer.
- [x] 2. Add the model rules.
- [x] 3. Add the standalone screens.
- [x] 4. Guard the routes.
- [x] 5. Handle a 401 everywhere.
- [x] 6. Remove the token injection.
- [x] 7. Update the contract documents.
- [x] **Commit.** `feat(web): sign in before the console opens` ← after steps 1-7
- [x] 8. Add the account menu.
- [x] 9. Sign out.
- [x] 10. Add the change password screen.
- [x] **Commit.** `feat(web): add the account menu and the change password screen` ← after steps 8-10

### [Remove the admin token read-only mode](04-implementation/06-read-only-removal/spec.md)
- [x] 1. Remove the server field.
- [x] 2. Regenerate the API types.
- [x] 3. Remove the UI gate.
- [x] **Commit.** `refactor(console): remove the admin token read-only mode` ← after steps 1-3

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Execution notes (2026-12-06)

- Gate screens follow the "6. Bowler: split, image left" option of the sign-in design artifact; the image is `public/sign-in-bowler.jpg`.
- Added at the user's request: the account menu is a row at the foot of the section rail (not the top bar), and the sign-in screen has no password reset hint.
- `AdminAuthService.sign_out()` and `change_password(change)` take no session argument: the route's `require_session` already proves the session.
- The root guard uses `queryClient.query` (`fetchQuery` is deprecated in the installed TanStack Query).
- Quality gate fixes (user-approved): URL-parser redirect check (tab, CR, LF and dot-segment paths), atomic key files with an empty-file error, API docs off in production, a sign-out failure message, a single-worker note in `.env.example`.
- Known limits kept: no sign-in rate limit; cookie renewal skips routes that return their own `Response`; multipart bodies are read before the 401.

## Task Order

```mermaid
flowchart LR
    M1[01 Auth storage] --> M2[02 Auth service]
    M2 --> M3[03 Auth API]
    M2 --> M4[04 Admin CLI]
    M3 --> M5[05 Web sign-in]
    M5 --> M6[06 Read-only removal]
    M4 --> G[Quality gate]
    M6 --> G
```

> [!NOTE]
> Module 04 can run in parallel with modules 03 to 06. It touches only `admin_cli.py`, the `Makefile` and `.importlinter`.
