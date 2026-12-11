# MCP in the user console

> "Sixty-nine tools, zero users who know the port. Documentation is the API nobody calls."
> - El Barto

## Overview

**Request**: Add an MCP section to the left sidebar. It tells the user how to connect the local MCP server of this project. It lists the main developer MCP hosts, checks if each host connected, explains how to use the agent and gives example requests. It shows the MCP state, also in the top bar health LEDs.

**Created**: 2026-12-10

## What

- A new sidebar group **Agents** with one level 1 section **MCP** (`/mcp`, shortcut `7`).
- The MCP screen: a page header, a figure strip and three underline tabs in `?tab=`.
    - **Connect**: the host list beside the steps of the selected host (`?host=`). Nine entries: Claude Code, Claude Desktop, Cursor, VS Code, Windsurf, Codex CLI, Gemini CLI, Zed and Other MCP host.
    - **What to ask**: curated example prompts, grouped by workflow, each with Copy.
    - **Tools**: the live tool list of the MCP server in a `DataTable`.
- A live check per host: Active (a call in the last 15 minutes), Seen (an older call) or Never.
- A selected host that never called shows "Waiting for <host>", polls every 2 s and offers a copyable test prompt.
- One-click install links for Cursor and VS Code.
- An **MCP** LED in the top bar next to API, Models and Storage. A status line on the sidebar item.

## Why

The MCP server (`apps/agent-interface`, `http://localhost:8765/mcp`) exists, but the console never mentions it. Only `scripts/dev-check.sh` prints one `claude mcp add` line. A user cannot see if the server runs, which hosts connected, or what to ask the agent.

## Impact

- **`apps/agent-interface`**: a FastMCP middleware records each client. A new `GET /status` route reports the server, its tools and its clients.
- **`apps/server`**: a new `mcp_clients` app database table, a status client for the MCP server, and `GET /mcp/status`.
- **`apps/web-frontend-ui`**: a new `features/mcp`, a new route, a new shell group, a rail signal and a top bar LED.
- **`DESIGN.md` and `project-architecture.md`**: the seventh level 1 section and the Agents group. The project rules require this update in the same change.

## Flow

```mermaid
sequenceDiagram
    participant Host as Coding agent (Claude Code, Cursor, ...)
    participant MCP as ragson-mcp :8765
    participant API as rag_server :8000
    participant DB as App database
    participant UI as Console /mcp
    Host->>MCP: initialize (clientInfo: name, version)
    MCP->>MCP: ClientActivity middleware records the client
    Host->>MCP: tools/call get_status
    MCP->>MCP: last_seen_at = now
    UI->>API: GET /mcp/status (session cookie)
    API->>MCP: GET /status
    MCP-->>API: server, tools, clients
    API->>DB: upsert mcp_clients (keep first seen, latest last seen)
    API-->>UI: McpStatus (server state, tools, clients with activity)
    UI->>UI: match clients to hosts, show Active / Seen / Never
```

## Watch out

> [!WARNING]
> Verify every host snippet against the current host docs before you ship. Config formats change often, and a wrong snippet breaks the first impression.

> [!WARNING]
> Confirm the `clientInfo.name` of each host with a real connection. The host match uses these names, and some are not documented.

> [!WARNING]
> Ask the user before you download the vendor logos. A download of an external file needs explicit permission.

> [!NOTE]
> The user's `~/.claude.json` defines `ragson-dev` at `http://localhost:8766/mcp`. Nothing in the repo uses port 8766. This is outside the plan, but the screen gives the correct URL.
