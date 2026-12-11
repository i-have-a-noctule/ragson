# rag_server MCP status API

| | |
|---|---|
| **What changes** | rag_server reads the MCP server status, keeps every client in the app database and serves `GET /mcp/status`. |
| **Who notices** | The console (module 03). Nobody else. |
| **Files** | 9 new · 10 edited · 0 deleted |
| **Depends on** | [MCP server status route](../01-mcp-server-status/spec.md) |

## Today → Proposed

**Today.** rag_server has no MCP knowledge. No table, setting or route names MCP.

**Proposed.** `GET /mcp/status` (admin only) returns the server state, the public MCP URL, the tools and each known client with `activity: "active" | "seen"`. The clients survive a restart of the MCP server in the `mcp_clients` table.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py` | `EDIT` | `+9 −0` | Adds the `MCP_CLIENTS` table. |
| `apps/server/src/rag_server/infrastructure/app_database/schemas.py` | `EDIT` | `~+8 −0` | Adds `McpClientRecord`. |
| `apps/server/src/rag_server/infrastructure/app_database/base.py` | `EDIT` | `~+30 −0` | Adds the `McpClientStore` ABC and `AppDatabase.mcp_clients`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/mcp_clients.py` | `NEW` | `~+55` | `SqlMcpClientStore`: merge upsert and list. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_database.py` | `EDIT` | `~+6 −0` | Builds the store and exposes `mcp_clients`. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+2 −0` | Adds `mcp_status_url`. |
| `apps/server/src/rag_server/infrastructure/mcp/__init__.py` | `NEW` | `+0` | Package marker. |
| `apps/server/src/rag_server/infrastructure/mcp/schemas.py` | `NEW` | `~+30` | Mirror of the MCP `ServerStatusReport`. |
| `apps/server/src/rag_server/infrastructure/mcp/status_client.py` | `NEW` | `~+35` | `McpStatusClient.read()`: `None` when the server does not answer. |
| `apps/server/src/rag_server/application/mcp/__init__.py` | `NEW` | `+0` | Package marker. |
| `apps/server/src/rag_server/application/mcp/schemas.py` | `NEW` | `~+35` | `McpStatus`, `McpClientStatus`, `McpToolStatus`. |
| `apps/server/src/rag_server/application/mcp/service.py` | `NEW` | `~+55` | `McpStatusService.status()`: read, record, classify. |
| `apps/server/src/rag_server/api/mcp/__init__.py` | `NEW` | `+0` | Package marker. |
| `apps/server/src/rag_server/api/mcp/router.py` | `NEW` | `~+20` | `GET /mcp/status`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+14 −0` | `get_mcp_status_service` dependency. |
| `apps/server/src/rag_server/main.py` | `EDIT` | `+2 −0` | Adds `mcp_router` to `CONSOLE_ROUTERS`. |
| `docker-compose.yml` | `EDIT` | `~+1 −0` | `MCP_STATUS_URL: http://mcp:8765` on the `server` service. |
| `.env.example` | `EDIT` | `~+3 −0` | Documents `MCP_STATUS_URL`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+70 −0` | Regenerated with `pnpm generate:api`. |

## Steps

### Unit 2 — `feat(server): store mcp clients in the app database`

- [ ] **1. Add the `mcp_clients` table.** Add `MCP_CLIENTS` to `METADATA`. `create_all` creates it on the next boot.
    - *Done when* a boot on an existing SQLite file creates the table and keeps the other tables.
- [ ] **2. Add the store contract.** Add `McpClientRecord`, the `McpClientStore` ABC and the abstract `AppDatabase.mcp_clients` property.
    - *Done when* pyright passes and every `AppDatabase` subclass implements `mcp_clients`.
- [ ] **3. Implement `SqlMcpClientStore`.** `record` merges in one transaction: the earliest `first_seen_at`, the latest `last_seen_at`, the latest version.
    - *Done when* a record of an older report does not move `last_seen_at` back.

> [!WARNING]
> Merge in Python inside one `engine.begin()` block. `upsert_rows` overwrites rows, and an MCP restart reports a later `first_seen_at` than the stored one.

### Unit 3 — `feat(server): add the mcp status endpoint`

- [ ] **4. Add the setting.** `mcp_status_url: str = "http://127.0.0.1:8765"`. Set `MCP_STATUS_URL: http://mcp:8765` on the compose `server` service.
    - *Done when* `Settings().mcp_status_url` reads the env value.
- [ ] **5. Add the status client.** `McpStatusClient.read()` calls `GET {mcp_status_url}/status` with a 2 s timeout and validates the report.
    - *Done when* `read()` returns `None` when port 8765 is closed, and a report when `make dev-mcp` runs.
- [ ] **6. Add the service.** `McpStatusService.status()` reads the report, records its clients and returns `McpStatus`.
    - *Done when* a client with `last_seen_at` 16 minutes ago reads `"seen"`, and one 14 minutes ago reads `"active"`.
- [ ] **7. Add the route.** `GET /mcp/status` in `api/mcp/router.py`, included in `CONSOLE_ROUTERS` behind `require_admin`.
    - *Done when* `curl -H "Authorization: Bearer $ADMIN_API_TOKEN" localhost:8000/mcp/status` prints the status.
- [ ] **8. Regenerate the wire types.** Run `pnpm --filter web-frontend-ui generate:api` and commit `schema.gen.ts`.
    - *Done when* `make check-api-contract` passes.

> [!WARNING]
> Keep the route synchronous (`def`, not `async def`). FastAPI runs it in the thread pool, so the blocking `httpx.Client` and the SQL store do not block the event loop.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/app_database/sql/tables.py
+++ b/apps/server/src/rag_server/infrastructure/app_database/sql/tables.py
@@ -79,3 +79,12 @@
 )
 
+MCP_CLIENTS = Table(
+    "mcp_clients",
+    METADATA,
+    Column("client_name", Text, primary_key=True),
+    Column("client_version", Text),
+    Column("first_seen_at", Text, nullable=False),
+    Column("last_seen_at", Text, nullable=False),
+)
+
 LEGACY_METADATA = MetaData()
```

### `apps/server/src/rag_server/main.py`

```diff
--- a/apps/server/src/rag_server/main.py
+++ b/apps/server/src/rag_server/main.py
@@ -12,4 +12,5 @@
 from rag_server.api.knowledge_bases.upload_limits import DraftUploadSizeLimitMiddleware
+from rag_server.api.mcp.router import router as mcp_router
 from rag_server.api.providers.router import router as providers_router
 from rag_server.api.rag.router import router as rag_router
 from rag_server.api.testsets.router import router as testsets_router
@@ -25,8 +26,9 @@
 CONSOLE_ROUTERS = (
     knowledge_base_router,
     testsets_router,
     rag_router,
     experiments_router,
     providers_router,
     infrastructure_router,
+    mcp_router,
 )
```

### `apps/server/src/rag_server/application/mcp/service.py` (new)

```python
ACTIVE_WINDOW = timedelta(minutes=15)
DEFAULT_MCP_URL = "http://localhost:8765/mcp"


class McpStatusService:
    def __init__(self, *, status_client: McpStatusClient, client_store: McpClientStore) -> None: ...

    def status(self) -> McpStatus:
        checked_at = datetime.now(UTC)
        report = self._status_client.read()
        if report is not None:
            self._client_store.record(tuple(map(_client_record, report.clients)))
        clients = sorted(self._client_store.list(), key=lambda client: client.last_seen_at, reverse=True)
        return McpStatus(
            server_state="running" if report is not None else "unreachable",
            mcp_url=report.mcp_url if report is not None else DEFAULT_MCP_URL,
            server_version=report.server_version if report is not None else None,
            started_at=report.started_at if report is not None else None,
            tools=() if report is None else tuple(map(_tool_status, report.tools)),
            clients=tuple(_client_status(client, checked_at=checked_at) for client in clients),
            active_window_minutes=int(ACTIVE_WINDOW.total_seconds() // 60),
            checked_at=checked_at,
        )


def _client_status(client: McpClientRecord, *, checked_at: datetime) -> McpClientStatus:
    activity = "active" if checked_at - client.last_seen_at <= ACTIVE_WINDOW else "seen"
    return McpClientStatus(..., activity=activity)
```

> [!DECISION]
> The server decides Active or Seen with one constant. The rail, the top bar and the MCP screen read the same `activity`, so they never disagree.

### `apps/server/src/rag_server/infrastructure/mcp/status_client.py` (new)

```python
class McpStatusClient:
    def __init__(self, *, base_url: str, timeout_seconds: float = 2.0) -> None: ...

    def read(self) -> ServerStatusReport | None:
        try:
            response = httpx.get(f"{self._base_url}/status", timeout=self._timeout_seconds)
            response.raise_for_status()
        except httpx.HTTPError as error:
            logger.info("mcp_status_unreachable", reason=str(error))
            return None
        return ServerStatusReport.model_validate_json(response.content)
```

> [!WARNING]
> Let a `ValidationError` propagate. A report in the wrong shape is a version mismatch between the two apps, not a stopped server.

### `apps/server/src/rag_server/api/mcp/router.py` (new)

```python
router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.get("/status", response_model=McpStatus)
def mcp_status(*, service: McpStatusService = Depends(get_mcp_status_service)) -> McpStatus:
    return service.status()
```

## Contracts

```python
McpServerState = Literal["running", "unreachable"]
McpClientActivity = Literal["active", "seen"]
McpToolEffect = Literal["read_only", "creates", "changes", "destructive"]

class McpToolStatus(FrozenModel):
    name: str
    description: str
    effect: McpToolEffect

class McpClientStatus(FrozenModel):
    client_name: str            # raw clientInfo.name; the console matches it to a host
    client_version: str | None
    first_seen_at: datetime
    last_seen_at: datetime
    activity: McpClientActivity

class McpStatus(FrozenModel):
    server_state: McpServerState
    mcp_url: str                # the URL for host configs
    server_version: str | None
    started_at: datetime | None
    tools: tuple[McpToolStatus, ...]
    clients: tuple[McpClientStatus, ...]   # newest last_seen_at first, kept across MCP restarts
    active_window_minutes: int  # 15
    checked_at: datetime
```

`GET /mcp/status` → `McpStatus`. Admin only (session cookie or bearer).
