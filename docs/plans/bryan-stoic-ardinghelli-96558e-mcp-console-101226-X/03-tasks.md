# Implementation Tasks

## Task Breakdown

### [MCP server status route](04-implementation/01-mcp-server-status/spec.md)
- [x] Add the client activity record
- [x] Add the middleware
- [x] Add the status schemas
- [x] Serve `GET /status`
- [x] Wire both in `build_server`
- [x] **Commit.** `feat(agent): record mcp clients and serve a status route` ← after steps 1-5

### [rag_server MCP status API](04-implementation/02-server-mcp-status-api/spec.md)
- [x] Add the `mcp_clients` table
- [x] Add the store contract
- [x] Implement `SqlMcpClientStore`
- [x] **Commit.** `feat(server): store mcp clients in the app database` ← after steps 1-3
- [x] Add the setting
- [x] Add the status client
- [x] Add the service
- [x] Add the route
- [x] Regenerate the wire types
- [x] **Commit.** `feat(server): add the mcp status endpoint` ← after steps 4-8

### [Console `mcp` feature](04-implementation/03-frontend-mcp-feature/spec.md)
- [x] Add the wire aliases and the search schema
- [x] Add the host catalog
- [x] Add the install links
- [x] Add the host match
- [x] Add the example prompts
- [x] Add the relative time format
- [x] Add the status query
- [x] **Commit.** `feat(mcp): add the mcp status query and host catalog` ← after steps 1-7

### [The MCP screen](04-implementation/04-mcp-screen/spec.md)
- [x] Add the four host marks (ask the user before each download)
- [x] **Commit.** `feat(mcp): add the cursor, vs code, windsurf and zed logos` ← after step 1
- [x] Add the route
- [x] Add the page frame
- [x] Show the unreachable server
- [x] Add the Connect tab
- [x] Add the host detail
- [x] Add the live check
- [x] Add the What to ask tab
- [x] Add the Tools tab
- [x] Add the section stylesheet
- [x] **Commit.** `feat(mcp): add the mcp screen with connect, examples and tools` ← after steps 2-10

### [Console shell](04-implementation/05-console-shell/spec.md)
- [x] Add the MCP section
- [x] Add the MCP signal and health
- [x] Feed the shell
- [x] Draw the LED
- [x] Update the two contract documents
- [x] **Commit.** `feat(shell): add the agents group with the mcp status` ← after steps 1-5

## Task Order

```mermaid
flowchart LR
  M1[01 MCP server /status] --> M2[02 rag_server /mcp/status]
  M2 --> M3[03 features/mcp model + query]
  M3 --> M4[04 MCP screen]
  M3 --> M5[05 Shell: group, rail, LED]
  M4 --> M5
```

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Deviations

- `get_mcp_status_service` lives in `api/mcp/dependencies.py`, as every other area composes its service there, not in `composition.py`.
- The middleware reads `session.client_params` on every request: protocol 2026-07-28 has no `initialize`, so client info rides each request.
- The unreachable alert shows `make dev-mcp` and `make up` as inline code, not in a `CodeSnippet`: a code canvas inside the alert frame breaks earned containers.
- Cursor and Windsurf show as "Grok Build (Cursor)" and "Devin Desktop (Windsurf)" with the Devin config, by the user's choice after web research. Claude Code and Gemini CLI use `--scope user`.
- Quality gate: the client merge moved into the SQL conflict clause, a `MCP_PUBLIC_URL` setting gives the outage URL, the 2 s poll stops after 2 minutes, one live region announces the first call, and copy failures show.
