# MCP server status route

| | |
|---|---|
| **What changes** | The MCP server records each client that calls it and reports itself at `GET /status`. |
| **Who notices** | Nobody directly. rag_server reads the route in module 02. |
| **Files** | 3 new · 1 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `ragson-mcp` serves only `/mcp`. Nothing records which hosts connect, and nothing outside MCP can list its tools.

**Proposed.** A middleware records `clientInfo.name`, `clientInfo.version` and the time of the last request per client. `GET http://127.0.0.1:8765/status` returns the server facts, the tool list and the clients.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/src/ragson_agent/mcp/client_activity.py` | `NEW` | `~+70` | `ClientActivity` (thread-safe record) and `ClientActivityMiddleware`. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/server_status.py` | `NEW` | `~+35` | `ServerStatusReport`, `ToolReport`, `ClientReport`. The wire contract with rag_server. |
| `apps/agent-interface/src/ragson_agent/mcp/status_route.py` | `NEW` | `~+40` | `register_status_route`: the `GET /status` custom route. |
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `EDIT` | `+5 −0` | Adds the middleware and the status route in `build_server`. |

## Steps

### Unit 1 — `feat(agent): record mcp clients and serve a status route`

- [ ] **1. Add the client activity record.** Create `ClientActivity` with `record(name, version)` and `clients()`. Key the record by client name.
    - *Done when* two calls of `record("cursor-vscode", "1.0")` keep one entry with the latest `last_seen_at`.
- [ ] **2. Add the middleware.** `ClientActivityMiddleware` reads `clientInfo` on initialize and on every request of the session.
    - *Done when* a `fastmcp.Client` call through the in-memory transport adds its client name to the record.
- [ ] **3. Add the status schemas.** Define the frozen report models of the Contracts section.
    - *Done when* pyright strict passes on `schemas/server_status.py`.
- [ ] **4. Serve `GET /status`.** Register a FastMCP custom route that returns `ServerStatusReport` as JSON.
    - *Done when* `curl http://127.0.0.1:8765/status` prints the server name, 69 tools and the clients.
- [ ] **5. Wire both in `build_server`.** Create one `ClientActivity` per server and pass it to the middleware and the route.
    - *Done when* `make test-agent` and `make lint` pass.

> [!WARNING]
> Verify the FastMCP 4.2.7 API before you write the code. Check `Middleware.on_initialize`, `on_request`, `add_middleware`, `custom_route` and the async tool list call in `.venv/lib/python3.12/site-packages/fastmcp`.

> [!WARNING]
> Never fail a request because of the record. Wrap nothing in `except Exception`: read `clientInfo` with plain attribute access, and skip the record when the session has no `client_params`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/agent-interface/src/ragson_agent/mcp/server.py`

```diff
--- a/apps/agent-interface/src/ragson_agent/mcp/server.py
+++ b/apps/agent-interface/src/ragson_agent/mcp/server.py
@@ -2,4 +2,6 @@
 from fastmcp import FastMCP
 
+from ragson_agent.mcp.client_activity import ClientActivity, ClientActivityMiddleware
 from ragson_agent.mcp.guidance import register_guidance
 from ragson_agent.mcp.services import ServicesLifespan
+from ragson_agent.mcp.status_route import register_status_route
@@ -30,6 +32,9 @@ def build_server(
     mcp = FastMCP(
         SERVER_NAME,
         instructions=INSTRUCTIONS,
         lifespan=ServicesLifespan(settings=settings, transport=transport),
     )
+    activity = ClientActivity()
+    mcp.add_middleware(ClientActivityMiddleware(activity))
+    register_status_route(mcp, settings=settings, activity=activity)
     register_status_tools(mcp)
```

### `apps/agent-interface/src/ragson_agent/mcp/client_activity.py` (new)

```python
class ClientActivity:
    def __init__(self) -> None:
        self._clients: dict[str, ClientReport] = {}
        self._lock = threading.Lock()

    def record(self, *, client_name: str, client_version: str | None) -> None:
        now = datetime.now(UTC)
        with self._lock:
            known = self._clients.get(client_name)
            self._clients[client_name] = ClientReport(
                client_name=client_name,
                client_version=client_version,
                first_seen_at=known.first_seen_at if known else now,
                last_seen_at=now,
            )

    def clients(self) -> tuple[ClientReport, ...]:
        with self._lock:
            return tuple(self._clients.values())


class ClientActivityMiddleware(Middleware):
    def __init__(self, activity: ClientActivity) -> None:
        self._activity = activity

    @override
    async def on_request(self, context: MiddlewareContext, call_next: CallNext) -> object:
        client_info = _client_info_of(context)  # None before initialize finishes
        if client_info is not None:
            self._activity.record(client_name=client_info.name, client_version=client_info.version)
        return await call_next(context)
```

> [!DECISION]
> Record on every request, not only on initialize. A host keeps its session open for hours, so `last_seen_at` must move with each tool call.

### `apps/agent-interface/src/ragson_agent/mcp/status_route.py` (new)

```python
def register_status_route(mcp: FastMCP, *, settings: AgentSettings, activity: ClientActivity) -> None:
    started_at = datetime.now(UTC)

    @mcp.custom_route("/status", methods=["GET"])
    async def status(_request: Request) -> JSONResponse:
        tools = await mcp.list_tools()  # verify the 4.2.7 name
        report = ServerStatusReport(
            server_name=SERVER_NAME,
            server_version=version("ragson-agent"),
            mcp_url=settings.mcp_url,
            started_at=started_at,
            tools=tuple(ToolReport(name=tool.name, description=first_line(tool.description), effect=effect_of(tool)) for tool in tools),
            clients=activity.clients(),
        )
        return JSONResponse(report.model_dump(mode="json"))
```

> [!DECISION]
> `effect_of` maps the tool annotations of `mcp/annotations.py` to `read_only`, `creates`, `changes` or `destructive`. The console shows this as the Effect column of the Tools tab.

## Contracts

```python
ToolEffect = Literal["read_only", "creates", "changes", "destructive"]

class ToolReport(FrozenModel):
    name: str
    description: str          # first line of the tool docstring
    effect: ToolEffect

class ClientReport(FrozenModel):
    client_name: str          # clientInfo.name, raw ("claude-code", "cursor-vscode", ...)
    client_version: str | None
    first_seen_at: datetime   # UTC, since this server process started
    last_seen_at: datetime

class ServerStatusReport(FrozenModel):
    server_name: str          # "ragson"
    server_version: str
    mcp_url: str              # settings.mcp_url, e.g. http://localhost:8765/mcp
    started_at: datetime
    tools: tuple[ToolReport, ...]
    clients: tuple[ClientReport, ...]
```

`GET /status` returns this model as JSON. rag_server mirrors it in module 02; keep the field names identical.
