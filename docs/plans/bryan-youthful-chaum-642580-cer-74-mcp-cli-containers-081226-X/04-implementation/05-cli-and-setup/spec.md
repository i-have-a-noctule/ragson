# CLI and admin setup

| | |
|---|---|
| **What changes** | The `ragson` CLI creates the first admin and the connections that need secrets. The secrets go from the user straight to the API. |
| **Who notices** | Users in a terminal, and agents that show them the command. |
| **Files** | 5 new · 2 edited · 0 deleted |
| **Depends on** | [Agent package](../03-agent-package/spec.md) |

## Today → Proposed

**Today.** The first admin needs the setup token from the server log and the browser. A provider key goes through the web form or `.env`.

**Proposed.** `ragson setup` reads the setup token from `data/auth/setup-token` and asks for a username and a hidden password. `ragson providers add openai --name OpenAI --capability llm` asks for the API key with a hidden prompt.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/auth/setup_token.py` | `EDIT` | `+16 −1` | `SetupTokenHolder(token_file=...)` writes the token with mode 0600 and deletes it on `clear()`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+2 −1` | `_prepare_admin_setup` passes `settings.auth_directory / SETUP_TOKEN_FILE_NAME`. |
| `apps/agent-interface/src/ragson_agent/cli/__init__.py` | `NEW` | `~+0` | Package marker. |
| `apps/agent-interface/src/ragson_agent/cli/app.py` | `NEW` | `~+60` | The Typer app, `main()`, `ragson setup` and `ragson mcp-command`. |
| `apps/agent-interface/src/ragson_agent/cli/connections.py` | `NEW` | `~+150` | `ragson providers add|update` and `ragson infrastructure add|update`. |
| `apps/agent-interface/src/ragson_agent/cli/secret_input.py` | `NEW` | `~+50` | `read_secrets(fields, *, from_stdin)`: hidden prompts or one value from stdin. |
| `apps/agent-interface/src/ragson_agent/cli/setup_token_file.py` | `NEW` | `~+25` | `read_setup_token(data_directory)`: the token, or `None`. |

## What the user sees

```text
$ ragson providers add openai --name "OpenAI" --capability llm --capability embedding
OpenAI needs: api_key
api_key (hidden): ********
✓ Connection usr_3f2a… created. Test: ok (gpt-5-mini, text-embedding-3-small)
  Open http://localhost:8080/providers/connections/usr_3f2a…

$ ragson setup
Setup token read from data/auth/setup-token
Username: bryan
Password (hidden): ********
Repeat password (hidden): ********
✓ Admin bryan created. Sign in at http://localhost:8080/sign-in
```

## Steps

### Unit 12 — `feat(auth): write the setup token to a file for the cli`

- [ ] **37. Write the token file.** `SetupTokenHolder.issue()` writes the token to `token_file` with `os.open(..., 0o600)`. `clear()` deletes the file. A missing parent folder is created.
    - *Done when* a fresh boot creates `data/auth/setup-token`, and `POST /auth/setup` deletes it.
- [ ] **38. Pass the path from composition.** Add `SETUP_TOKEN_FILE_NAME = "setup-token"` beside the other auth file names.
    - *Done when* `make test-server` passes.

> [!WARNING]
> Keep the token in memory as the source of truth. The file is only a copy for the CLI; `matches()` never reads it.

### Unit 13 — `feat(cli): add ragson setup and connection commands`

- [ ] **39. Write the Typer app.** `ragson --web-url URL` overrides `RAGSON_WEB_URL` for every command. Errors print the API `detail` in red and exit with code 1.
    - *Done when* `uv run ragson --help` lists `setup`, `providers`, `infrastructure` and `mcp-command`.
- [ ] **40. Write `ragson setup`.** Read the token file in `./data/auth/`. If it is missing, prompt for the token, hidden. Ask the username, then the password twice. Call `POST /auth/setup` without a bearer token.
    - *Done when* a fresh stack accepts the new admin in the browser.
- [ ] **41. Write `read_secrets`.** Read the secret fields of the type from `GET /providers/types` or `GET /infrastructure/types`. Prompt each with `typer.prompt(hide_input=True)`. With `--secret-stdin`, read one line from stdin and refuse a type with more than one secret field.
    - *Done when* `echo sk-test | ragson providers add openai --name T --capability llm --secret-stdin` creates the connection without a prompt.
- [ ] **42. Write the connection commands.** `add TYPE --name --capability... --setting key=value...`. `update CONNECTION_ID [--name] [--setting key=value...] [--secret FIELD...]` prompts only for the named secret fields. After a provider `add`, call `POST /providers/connections/{id}/test` and print the result.
    - *Done when* `ragson infrastructure add qdrant --name Cloud --setting url=https://... ` asks for `api_key`.
- [ ] **43. Write `ragson mcp-command`.** Print `claude mcp add --transport http ragson http://localhost:8765/mcp` with the configured host and port.
    - *Done when* the printed command registers the server in Claude Code.

> [!WARNING]
> Never accept a secret as an option value. A value on the command line stays in the shell history and in `ps` output.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/auth/setup_token.py`

```diff
--- a/apps/server/src/rag_server/application/auth/setup_token.py
+++ b/apps/server/src/rag_server/application/auth/setup_token.py
@@ -1,3 +1,5 @@
 import hmac
+import os
 import secrets
 import threading
+from pathlib import Path
@@ -5,16 +7,19 @@
 SETUP_PATH = "/setup"
 SETUP_TOKEN_BYTES = 16
 SETUP_TOKEN_ENCODING = "utf-8"
+SETUP_TOKEN_FILE_MODE = 0o600
 BANNER_RULE = "═" * 64
 
 
 class SetupTokenHolder:
-    def __init__(self) -> None:
+    def __init__(self, *, token_file: Path | None = None) -> None:
         self._lock = threading.Lock()
         self._token: str | None = None
+        self._token_file = token_file
 
     def issue(self) -> str:
         with self._lock:
             self._token = secrets.token_hex(SETUP_TOKEN_BYTES)
+            self._write_token_file(self._token)
             return self._token
 
@@ -30,3 +35,13 @@ class SetupTokenHolder:
     def clear(self) -> None:
         with self._lock:
             self._token = None
+            if self._token_file is not None:
+                self._token_file.unlink(missing_ok=True)
+
+    def _write_token_file(self, token: str) -> None:
+        if self._token_file is None:
+            return
+        self._token_file.parent.mkdir(parents=True, exist_ok=True)
+        descriptor = os.open(self._token_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, SETUP_TOKEN_FILE_MODE)
+        with os.fdopen(descriptor, "w", encoding=SETUP_TOKEN_ENCODING) as token_file:
+            token_file.write(token)
```

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -723,3 +723,4 @@ def _prepare_admin_setup(app: FastAPI, settings: Settings) -> None:
 def _prepare_admin_setup(app: FastAPI, settings: Settings) -> None:
-    app.state.admin_setup = SetupTokenHolder()
+    token_file = settings.auth_directory / SETUP_TOKEN_FILE_NAME
+    app.state.admin_setup = SetupTokenHolder(token_file=token_file)
     try:
```

### `apps/agent-interface/src/ragson_agent/cli/connections.py` (new)

```python
providers_app = typer.Typer(help="Model provider connections. Secrets are asked with a hidden prompt.")

@providers_app.command("add")
def add_provider(
    provider_type: str,
    name: Annotated[str, typer.Option("--name")],
    capabilities: Annotated[list[str], typer.Option("--capability")],
    setting: Annotated[list[str], typer.Option("--setting", help="key=value, repeat for each field")] = [],
    secret_stdin: Annotated[bool, typer.Option("--secret-stdin")] = False,
) -> None:
    run_command(add_connection(ConnectionDomain.PROVIDERS, provider_type, name, capabilities, settings_from(setting), secret_stdin=secret_stdin))
```

> [!DECISION]
> The CLI is synchronous for the user but reuses the async `RagsonApi` through `asyncio.run`, so one client serves both commands.
