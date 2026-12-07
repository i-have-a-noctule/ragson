# Admin password reset command

| | |
|---|---|
| **What changes** | `make admin-reset-password` sets a new admin password from the terminal and signs out every browser. |
| **Who notices** | The operator who forgot the password. |
| **Files** | 1 new · 2 edited · 0 deleted |
| **Depends on** | [Auth service and setup token](../02-auth-service/spec.md) |

## Today → Proposed

**Today.** No password exists, so no recovery path exists.

**Proposed.** The command asks twice for the new password with hidden input. It writes the bcrypt hash and increments `session_version` in one statement. The running server accepts the new password at once.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/admin_cli.py` | `NEW` | `~+60` | `main(argv)` with the `reset-password` subcommand. |
| `Makefile` | `EDIT` | `+4 −1` | The `admin-reset-password` target and its `.PHONY` entry. |
| `.importlinter` | `EDIT` | `+1 −1` | Puts `rag_server.admin_cli` on the top layer, next to `rag_server.main`. |

## What the user sees

```text
$ make admin-reset-password
uv run python -m rag_server.admin_cli reset-password
New password for admin "bryan":
Repeat the new password:
Password changed for "bryan". Every browser is signed out.

$ make admin-reset-password        # before /setup
No admin exists yet. Start the server and open /setup.
```

## Steps

### Unit 6 — `feat(auth): add a command that resets the admin password`

- [ ] **1. Add the command module.** Create `rag_server/admin_cli.py` with `argparse` and one `reset-password` subcommand. Read both passwords with `getpass.getpass`.
    - *Done when* `uv run python -m rag_server.admin_cli --help` lists `reset-password`.
- [ ] **2. Reset through the service.** Call `get_admin_auth_service().reset_password(SecretStr(password))`. Print the result line. Return exit code 0.
    - *Done when* a sign-in with the new password works while the server runs, and an old cookie gets `401`.
- [ ] **3. Handle the failures.** Return exit code 1 with one line for a mismatch, `AdminNotSetUpError`, `PasswordPolicyError` and `AdminAccountStoreError`.
    - *Done when* each failure prints one sentence and no traceback.
- [ ] **4. Add the Makefile target.** Add `admin-reset-password` after `dev-server`. Add it to `.PHONY`.
    - *Done when* `make admin-reset-password` starts the prompt from the repository root.
- [ ] **5. Place the module in the layer contract.** Change the top layer to `rag_server.main | rag_server.admin_cli`.
    - *Done when* `uv run lint-imports` passes.

> [!WARNING]
> Never accept the password as a command argument or an environment variable. Arguments show in `ps` and in the shell history.

> [!WARNING]
> Run the command from the repository root. The settings resolve `./data/providers.sqlite3` against the working directory. The Makefile target already does this.

## Changes

> [!NOTE]
> Snippets are orientative.

### `Makefile`

```diff
--- a/Makefile
+++ b/Makefile
@@ -5,1 +5,1 @@
-.PHONY: install infra-up infra-down dev dev-server dev-web dev-ready build-web test test-sdk test-server lint format check-prompt check-api-contract refresh-model-benchmarks check
+.PHONY: install infra-up infra-down dev dev-server dev-web dev-ready build-web admin-reset-password test test-sdk test-server lint format check-prompt check-api-contract refresh-model-benchmarks check
@@ -26,2 +26,5 @@
 dev-server:
 	uv run uvicorn rag_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/rag-sdk/src
+
+admin-reset-password:
+	uv run python -m rag_server.admin_cli reset-password
```

### `.importlinter`

```diff
--- a/.importlinter
+++ b/.importlinter
@@ -16,3 +16,3 @@
 layers =
-    rag_server.main
+    rag_server.main | rag_server.admin_cli
     rag_server.api
```

> [!DECISION]
> `|` marks independent siblings in import-linter 2.x (the lock pins 2.15). `main` and `admin_cli` are two entry points, and neither imports the other.

### `apps/server/src/rag_server/admin_cli.py` (new)

```python
RESET_PASSWORD_COMMAND = "reset-password"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="rag_server.admin_cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser(RESET_PASSWORD_COMMAND, help="Set a new admin password and sign out every browser.")
    parser.parse_args(argv)
    return _reset_password(get_admin_auth_service())


def _reset_password(auth: AdminAuthService) -> int:
    password = getpass.getpass("New password: ")
    if getpass.getpass("Repeat the new password: ") != password:
        print("The passwords do not match. Nothing changed.", file=sys.stderr)
        return 1
    try:
        username = auth.reset_password(SecretStr(password))
    except AdminNotSetUpError:
        print("No admin exists yet. Start the server and open /setup.", file=sys.stderr)
        return 1
    except PasswordPolicyError as error:
        print(f"{error} Nothing changed.", file=sys.stderr)
        return 1
    print(f'Password changed for "{username}". Every browser is signed out.')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

> [!NOTE]
> The prompt names the username only after the service reads it. Read the account first if the first prompt must show the username.
