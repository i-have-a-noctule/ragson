# Startup logo

| | |
|---|---|
| **What changes** | The terminal shows the Ragson bowler hat and the word `ragson` in ASCII when the platform starts. |
| **Who notices** | The operator who runs `make dev`, `make up` or a container. |
| **Files** | 2 new · 5 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `make dev` prints the mixed startup lines of uvicorn, vite and fastmcp. No line names the product.

**Proposed.** `make dev` and `make up` print the logo once, before the processes start. A server or an MCP server that starts alone prints the logo to stderr.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/startup_banner.py` | `NEW` | `+38` | Holds `RAGSON_LOGO`, `startup_banner(color=...)` and a `__main__` entry for the Makefile. |
| `apps/agent-interface/src/ragson_agent/startup_banner.py` | `NEW` | `~+30` | The same art and the line "MCP server". The agent package does not import `rag_server`. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+1` | Adds `startup_banner: bool = True` (env `STARTUP_BANNER`). |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+3 −0` | `lifespan` writes the banner after `configure_logging`. |
| `apps/agent-interface/src/ragson_agent/settings.py` | `EDIT` | `~+1` | Adds `startup_banner: bool = True` (env `RAGSON_STARTUP_BANNER`). |
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `EDIT` | `~+3` | `main()` writes the banner before `run`. |
| `Makefile` | `EDIT` | `+6 −3` | `dev` and `up` print the logo; `dev-server` and `dev-mcp` turn the process banner off. |

## What the user sees

```text
BEFORE                                  AFTER
$ make dev                              $ make dev
INFO:  Will watch for changes ...            ▄▄████▄▄
VITE v7 ready in 412 ms                     ▐████████▌
INFO:  Started server process ...          ▀▀▀▀▀▀▀▀▀▀▀▀
...                                     ┬─┐┌─┐┌─┐┌─┐┌─┐┌┐┌
                                        ├┬┘├─┤│ ┬└─┐│ ││││
                                        ┴└─┴ ┴└─┘└─┘└─┘┘└┘
                                        Compare RAG pipelines on one test set.
                                        INFO:  Will watch for changes ...
no product line                         one violet logo, then the logs
```

## Steps

### Unit 1 — `feat(server): print the ragson logo at startup`

- [ ] **1. Draw the art.** Generate `ragson` with a small figlet font on patorjk.com (for example "Calvin S"). Draw the hat above the word, brim on the top line of the word.
    - *Done when* the art is at most 60 columns wide and 8 lines high.
- [ ] **2. Add the banner module of the server.** Add `RAGSON_LOGO`, `TAGLINE` and `startup_banner(*, color: bool) -> str`. Colour the hat and the word with the Signal Violet escape when `color` is true.
    - *Done when* `uv run python -m rag_server.startup_banner` prints the logo.
- [ ] **3. Print the banner in `lifespan`.** Add the `startup_banner` setting. Write the banner to stderr after `configure_logging` when the setting is true.
    - *Done when* `uv run uvicorn rag_server.main:app` prints the logo before the first log line.

> [!WARNING]
> Write the banner with `sys.stderr.write`, not with the logger. In production the logger renders JSON, so a logged banner becomes one unreadable JSON line.

### Unit 2 — `feat(agent-interface): print the ragson logo when the mcp server starts`

- [ ] **4. Add the banner module of the agent.** Copy the art into `ragson_agent/startup_banner.py`. Add the line "MCP server" under the tagline.
    - *Done when* the two art constants are equal.
- [ ] **5. Print the banner in `main()`.** Add the `startup_banner` setting. Write the banner before `build_server(...).run(...)` when the setting is true.
    - *Done when* `uv run --project apps/agent-interface ragson-mcp` prints the logo.

### Unit 3 — `build(make): print the logo once in make dev and make up`

- [ ] **6. Print the logo from the Makefile.** Add a `logo` target that runs the server module. Call it first in `dev` and `up`.
    - *Done when* `make dev` prints the logo once, above the parallel logs.
- [ ] **7. Turn off the process banners in dev.** Prefix `dev-server` with `STARTUP_BANNER=false` and `dev-mcp` with `RAGSON_STARTUP_BANNER=false`.
    - *Done when* a hot reload of the server prints no logo.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/startup_banner.py` (new)

```python
import os
import sys
from typing import TextIO

SIGNAL_VIOLET = "\033[38;2;182;171;255m"
RESET = "\033[0m"
TAGLINE = "Compare RAG pipelines on one test set."
RAGSON_LOGO = """\
     ▄▄████▄▄
    ▐████████▌
   ▀▀▀▀▀▀▀▀▀▀▀▀
┬─┐┌─┐┌─┐┌─┐┌─┐┌┐┌
├┬┘├─┤│ ┬└─┐│ ││││
┴└─┴ ┴└─┘└─┘└─┘┘└┘"""


def uses_color(stream: TextIO) -> bool:
    return stream.isatty() and "NO_COLOR" not in os.environ


def startup_banner(*, color: bool) -> str:
    logo = f"{SIGNAL_VIOLET}{RAGSON_LOGO}{RESET}" if color else RAGSON_LOGO
    return f"\n{logo}\n{TAGLINE}\n\n"


if __name__ == "__main__":
    sys.stdout.write(startup_banner(color=uses_color(sys.stdout)))
```

### `apps/server/src/rag_server/composition.py`

```diff
--- a/apps/server/src/rag_server/composition.py
+++ b/apps/server/src/rag_server/composition.py
@@ -931,3 +931,6 @@ async def lifespan(app: FastAPI) -> AsyncIterator[None]:
     configure_litellm_runtime(LiteLLMRuntimeConfig())
     settings = overridden_provider(app, get_settings)()
     configure_logging(settings.environment)
+    if settings.startup_banner:
+        sys.stderr.write(startup_banner(color=uses_color(sys.stderr)))
+        sys.stderr.flush()
```

> [!DECISION]
> The banner is in `lifespan`, not at import time. Tests that import `rag_server.main` do not print it, and `TestHarness` can turn it off through the settings override.

### `Makefile`

```diff
--- a/Makefile
+++ b/Makefile
@@ -24,6 +24,7 @@ infra-down:
 up:
+	@uv run --no-sync python -m rag_server.startup_banner
 	@scripts/ensure-env.sh
 	@scripts/dev-check.sh stack-ports
 	docker compose $$(scripts/compose-profiles.sh) --profile app up -d --build --wait
 	@scripts/dev-check.sh stack-ready
@@ -38,15 +39,16 @@ down:
 dev:
+	@uv run --no-sync python -m rag_server.startup_banner
 	@scripts/ensure-env.sh
 	@scripts/dev-check.sh ports
 	@$(MAKE) --no-print-directory infra-up
 	@$(MAKE) --no-print-directory -j4 dev-server dev-web dev-mcp dev-ready
@@ -47,7 +49,7 @@ dev-ready:
 dev-mcp:
-	RAGSON_WEB_URL=http://localhost:5174 RAGSON_API_URL=http://127.0.0.1:8000 $(AGENT) ragson-mcp
+	RAGSON_STARTUP_BANNER=false RAGSON_WEB_URL=http://localhost:5174 RAGSON_API_URL=http://127.0.0.1:8000 $(AGENT) ragson-mcp
 
 dev-server:
-	uv run uvicorn rag_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/rag-sdk/src
+	STARTUP_BANNER=false uv run uvicorn rag_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/rag-sdk/src
```

> [!WARNING]
> Keep `--no-sync` on the logo line. Without it, `uv run` syncs the environment before `ensure-env.sh` runs, and the first `make dev` gets slower.

> [!DECISION]
> The agent package keeps its own copy of the art. The MCP image installs only `apps/agent-interface`, so it cannot import `rag_server`.
