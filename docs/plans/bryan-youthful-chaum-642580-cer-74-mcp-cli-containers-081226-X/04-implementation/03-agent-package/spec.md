# Agent package

| | |
|---|---|
| **What changes** | A new workspace package `ragson-agent` gives the MCP server and the CLI one typed HTTP client, one settings class and one map of UI URLs. |
| **Who notices** | Nobody (internal). Modules 04 and 05 build on it. |
| **Files** | 9 new · 5 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** Only the browser calls the API. No Python client of the API exists, and no code knows the UI URLs.

**Proposed.** `apps/agent-interface/src/ragson_agent/` holds `RagsonApi` (an `httpx.AsyncClient` with the bearer token), `AgentSettings`, `UiUrls` and `Inbox`. Lint, types and import rules cover it like the other packages.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/pyproject.toml` | `NEW` | `~+30` | Package `ragson-agent`, scripts `ragson` and `ragson-mcp`. Dependencies are added with `uv add`. |
| `apps/agent-interface/src/ragson_agent/__init__.py` | `NEW` | `~+0` | Package marker. |
| `apps/agent-interface/src/ragson_agent/settings.py` | `NEW` | `~+45` | `AgentSettings`: web URL, API URL, admin token, inbox folder, MCP host and port. |
| `apps/agent-interface/src/ragson_agent/api_client.py` | `NEW` | `~+90` | `RagsonApi`: `get`, `post`, `put`, `patch`, `delete`, `upload`; turns errors into `RagsonApiError`. |
| `apps/agent-interface/src/ragson_agent/errors.py` | `NEW` | `~+35` | `RagsonAgentError`, `RagsonApiError`, `BackendUnreachableError`, `InboxPathError`. |
| `apps/agent-interface/src/ragson_agent/ui_urls.py` | `NEW` | `~+80` | `UiUrls`: one method per UI screen that the agents link to. |
| `apps/agent-interface/src/ragson_agent/inbox.py` | `NEW` | `~+45` | `Inbox.resolve(relative_path)` and `Inbox.list_files()`, which refuse any path outside the inbox. |
| `apps/agent-interface/tests/conftest.py` | `NEW` | `~+40` | Fixture: `RagsonApi` on `httpx.ASGITransport(create_app())` with the harness overrides. |
| `pyproject.toml` | `EDIT` | `+4 −3` | Workspace member, ruff `src`, pytest `testpaths`, `known-first-party`. |
| `pyrightconfig.json` | `EDIT` | `~+6 −1` | Include the package and add its execution environment. |
| `.importlinter` | `EDIT` | `+8 −0` | Root package `ragson_agent` and the contract "ragson_agent never imports rag_server or rag_sdk". |
| `Makefile` | `EDIT` | `~+3 −3` | `PYTHONPATH` and the `lint` and `format` paths include `apps/agent-interface`. |
| `uv.lock` | `EDIT` | `~+60` | `fastmcp`, `typer` and `httpx` as direct dependencies of `ragson-agent`. |

## Steps

### Unit 5 — `build(agent): add the ragson-agent workspace package`

- [ ] **16. Create the package.** Run `uv init --package --lib apps/agent-interface --name ragson-agent`. Then add `[project.scripts]` `ragson = "ragson_agent.cli.app:main"` and `ragson-mcp = "ragson_agent.mcp.server:main"`.
    - *Done when* `uv sync` lists `ragson-agent` as a workspace member.
- [ ] **17. Add the dependencies.** Run `uv add --package ragson-agent "fastmcp>=4.2.7,<5" "typer>=0.27" httpx pydantic-settings`.
    - *Done when* `uv lock --check` passes and `pydantic-ai-slim` stays at `1.107.9` without MCP extras.
- [ ] **18. Register the package in the tooling.** Edit `pyproject.toml`, `pyrightconfig.json`, `.importlinter` and `Makefile` as in Changes.
    - *Done when* `make lint` passes with the empty package.

> [!WARNING]
> Do not add the `mcp` or `fastmcp` extra of `pydantic-ai-slim`. Version 1.107.9 pins `fastmcp<4`, and the lock fails to resolve.

### Unit 6 — `feat(agent): add the api client, settings and ui urls`

- [ ] **19. Write `AgentSettings`.** Read `.env` from the working folder, with the variables in Contracts. Derive `api_url` from `web_url` plus `/api` when `RAGSON_API_URL` is not set.
    - *Done when* `AgentSettings()` with only `ADMIN_API_TOKEN` gives `api_url == "http://localhost:8080/api"`.
- [ ] **20. Write `RagsonApi`.** Send `Authorization: Bearer <token>` on every call. Turn a FastAPI error body `{"detail": ...}` into `RagsonApiError(status_code, detail)`. Turn a connection error into `BackendUnreachableError` with the API URL in the message.
    - *Done when* a 404 from the API raises `RagsonApiError` with `status_code == 404`.
- [ ] **21. Write `UiUrls` and `Inbox`.** Use the route list in Contracts. Build query strings with `urllib.parse.urlencode`, never by string joins.
    - *Done when* `UiUrls.experiment("e1", view="overview")` returns `http://localhost:8080/experiments/e1?view=overview`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `.importlinter`

```diff
--- a/.importlinter
+++ b/.importlinter
@@ -1,6 +1,7 @@
 [importlinter]
 root_packages =
     rag_sdk
     rag_server
+    ragson_agent
 include_external_packages = True
 
 [importlinter:contract:sdk-independent]
@@ -10,3 +11,10 @@ type = forbidden
 source_modules = rag_sdk
 forbidden_modules = rag_server
 
+[importlinter:contract:agent-over-http]
+name = ragson_agent reaches the server only over HTTP
+type = forbidden
+source_modules = ragson_agent
+forbidden_modules =
+    rag_server
+    rag_sdk
+
```

> [!DECISION]
> `ragson_agent` imports neither `rag_server` nor `rag_sdk`. The jobs live in the memory of the API process, and the image of the agent stays small without torch.

### `pyproject.toml`

```diff
--- a/pyproject.toml
+++ b/pyproject.toml
@@ -7,2 +7,2 @@
 [tool.uv.workspace]
-members = ["packages/*", "apps/server"]
+members = ["packages/*", "apps/server", "apps/agent-interface"]
@@ -27,1 +27,1 @@
-testpaths = ["packages/rag-sdk/tests", "apps/server/tests"]
+testpaths = ["packages/rag-sdk/tests", "apps/server/tests", "apps/agent-interface/tests"]
@@ -37,1 +37,2 @@
-src = ["packages/rag-sdk/src", "apps/server/src", "packages/rag-sdk/tests", "apps/server/tests"]
+src = ["packages/rag-sdk/src", "apps/server/src", "apps/agent-interface/src",
+       "packages/rag-sdk/tests", "apps/server/tests", "apps/agent-interface/tests"]
@@ -100,1 +101,1 @@
-known-first-party = ["rag_sdk", "rag_server"]
+known-first-party = ["rag_sdk", "rag_server", "ragson_agent"]
```

### `apps/agent-interface/src/ragson_agent/api_client.py` (new)

```python
class RagsonApi:
    def __init__(self, *, settings: AgentSettings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._client = httpx.AsyncClient(
            base_url=settings.api_url,
            headers={"Authorization": f"Bearer {settings.admin_api_token.get_secret_value()}"},
            timeout=settings.request_timeout_seconds,
            transport=transport,
        )

    async def get(self, path: str, *, params: Mapping[str, QueryValue] | None = None) -> JsonValue: ...
    async def post(self, path: str, *, json: JsonValue | None = None, params: ... = None) -> JsonValue: ...
    async def upload(self, path: str, *, files: Sequence[UploadFile], form: Mapping[str, str | Sequence[str]]) -> JsonValue: ...

    async def _send(self, request: httpx.Request) -> JsonValue:
        try:
            response = await self._client.send(request)
        except httpx.TransportError as error:
            raise BackendUnreachableError(self._client.base_url) from error
        if response.is_error:
            raise RagsonApiError(status_code=response.status_code, detail=_detail_of(response))
        return response.json() if response.content else None
```

> [!DECISION]
> The client returns `JsonValue`. Each MCP tool validates the parts it reads into its own pydantic model. A copy of every server model would break rule "no hand-written mirror of a backend model" and drift from it.

## Contracts

Environment variables read by `AgentSettings`:

| Variable | Default | Use |
|---|---|---|
| `ADMIN_API_TOKEN` | required | Bearer token for every API call. |
| `RAGSON_WEB_URL` | `http://localhost:8080` | Base of every UI URL. `make dev` sets `http://localhost:5174`. |
| `RAGSON_API_URL` | `RAGSON_WEB_URL` + `/api` | The MCP container sets `http://server:8000`. |
| `RAGSON_INBOX_DIRECTORY` | `./data/inbox` | The container sets `/inbox`. |
| `RAGSON_MCP_HOST` | `127.0.0.1` | The container sets `0.0.0.0`; compose publishes only on `127.0.0.1`. |
| `RAGSON_MCP_PORT` | `8765` | |
| `RAGSON_REQUEST_TIMEOUT_SECONDS` | `60` | `ask_question` and uploads need long calls. |

`UiUrls` methods (the paths come from `apps/web-frontend-ui/src/routes`):

```python
class UiUrls:
    def experiments(self, *, knowledge_base_id: str | None = None) -> str: ...            # /experiments?knowledgeBase=
    def new_experiment(self, *, knowledge_base_id=None, testset_id=None, strategy=None) -> str: ...  # /experiments/new
    def experiment(self, experiment_id: str, *, view: ExperimentView = "overview", question: str | None = None) -> str: ...
    def knowledge_base(self, knowledge_base_id: str, *, tab: Literal["files", "indexes", "details"] = "files") -> str: ...
    def knowledge_base_draft(self, knowledge_base_id: str) -> str: ...                    # /knowledge-bases/new?knowledgeBaseId=
    def knowledge_base_chunking(self, knowledge_base_id: str) -> str: ...                 # ...&step=chunking
    def new_index(self, knowledge_base_id: str) -> str: ...                               # /knowledge-bases/new-index?knowledgeBaseId=
    def testset(self, testset_id: str, *, tab: Literal["cases", "generation", "experiments", "details"] = "cases") -> str: ...
    def testset_generation(self, generation_id: str) -> str: ...                          # /testsets/generate?generationId=
    def provider_connection(self, connection_id: str) -> str: ...
    def new_provider_connection(self, *, provider_type: str | None = None) -> str: ...
    def provider_role(self, role: str) -> str: ...                                        # /providers/roles/{role}
    def store_chooser(self, kind: str) -> str: ...                                        # /infrastructure/stores/{kind}
    def infrastructure_connection(self, connection_id: str) -> str: ...
    def new_infrastructure_connection(self, *, kind: str | None = None) -> str: ...
    def setup(self) -> str: ...                                                           # /setup
```

`ExperimentView` is `overview | scoreboard | latency | categories | questions`.
