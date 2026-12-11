# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Architecture

**Q:** The MCP server is a separate process. How does the console learn which hosts connected?
**A:** MCP serves `/status`.
**Decision:** A FastMCP middleware records `clientInfo` on initialize and on each request. The MCP server serves `GET /status`. rag_server reads it in `GET /mcp/status` for the console. rag_server stays the only door of the browser.
**Rejected:** A push from MCP to rag_server adds a write endpoint and a dependency loop. Reachability only cannot tell hosts apart.

**Q:** How long does the console remember which hosts connected?
**A:** App database.
**Decision:** rag_server upserts the clients of each status read into a new `mcp_clients` table. The upsert keeps the earliest `first_seen_at` and the latest `last_seen_at`. A host stays "Seen" after a restart of the MCP server.
**Rejected:** In memory only loses the history at each restart of the MCP server.

### 🏷️ Navigation

**Q:** What is the name of the new sidebar group?
**A:** Agents.
**Decision:** The group `Agents` follows `Configure` and holds one section: MCP (`/mcp`, icon `Bot`, shortcut `7`).
**Rejected:** "Special" says nothing about the content. "Connect" was the alternative.

**Q:** Which developer hosts get instructions?
**A:** Eight hosts plus a generic entry.
**Decision:** Claude Code, Claude Desktop, Cursor, VS Code (Copilot), Windsurf, Codex CLI, Gemini CLI, Zed, and "Other MCP host" with the raw URL and a generic JSON config. A client that matches no host shows under Other with its raw name.
**Rejected:** Five hosts leave out common tools.

### 🏷️ Screen

**Q:** What is the layout of the MCP screen?
**A:** Tabs and a host split.
**Decision:** Page header, figure strip (Server, Active hosts, Known hosts, Tools). Underline tabs in `?tab=`: Connect (host list beside the selected host, as Architectures does), What to ask, Tools.
**Rejected:** One long page buries the status. A host split only has no place for the tool list.

**Q:** What does the MCP LED in the top bar mean?
**A:** Server and host.
**Decision:** Violet when the server runs and a host called in the last 15 minutes. Hollow ring when the server runs and no host is active. Coral when the server is unreachable. The label is `MCP` or `MCP 2`, with the count of active hosts.
**Rejected:** Server only hides whether any agent uses Ragson.

**Q:** Include one-click install links for Cursor and VS Code?
**A:** Yes, where supported.
**Decision:** "Add to Cursor" and "Add to VS Code" are `text` actions with `ExternalLink`. They sit beside the manual config. Other hosts get a copyable command or config.
**Rejected:** Manual only adds friction where the host offers a link.

**Q:** What do hosts without a logo show?
**A:** Add official SVGs.
**Decision:** Add `cursor.svg`, `vscode.svg`, `windsurf.svg` and `zed.svg` to `public/logos/` as mono marks. Claude Code and Claude Desktop use `anthropic.svg`, Codex CLI uses `openai.svg`, Gemini CLI uses `gemini.svg`. Other uses the lucide `Cable` icon.
**Rejected:** A generic lucide icon makes hosts hard to tell apart.

### 🏷️ Content

**Q:** Where do the example prompts come from?
**A:** Curated in the console.
**Decision:** A typed list in `features/mcp/model/example-prompts.ts`, grouped by workflow. Each prompt has Copy and names the tools it uses. The tool names are checked against the live tool list in a test fixture.
**Rejected:** MCP prompts show nothing when the server is down.

**Q:** What does the detail of a host that never called do?
**A:** Live wait and a test prompt. The user named the prompt: "give me the main capabilities of the ragson mcp".
**Decision:** The last step reads "Waiting for <host>" with a busy LED. The status query polls every 2 s while the selected host is Never. The step shows the copyable test prompt `Give me the main capabilities of the Ragson MCP`. It turns into "Connected" on the first call.
**Rejected:** A static status needs a manual refresh.

**Q:** How does a host that called before, but not recently, show?
**A:** Active, Seen, Never.
**Decision:** Active: a call in the last 15 minutes (violet). Seen: an older call, with "Last call 2 days ago" (hollow ring). Never: no call (hollow ring). The server computes Active or Seen with one constant, so every screen agrees.
**Rejected:** Connected or Not connected keeps a removed config "Connected" forever.

### 🏷️ Decisions taken by the agent

- **Freshness lives on the server.** `ACTIVE_WINDOW = timedelta(minutes=15)` in `application/mcp/service.py`. The response carries `activity: "active" | "seen"` per client.
- **Host match lives in the console.** rag_server reports raw client names. `features/mcp/model/mcp-hosts.ts` matches them to hosts, next to the host copy.
- **The probe URL is a server setting.** `MCP_STATUS_URL`, default `http://127.0.0.1:8765`. Compose sets `http://mcp:8765`. The public URL for snippets comes from the MCP report. When the server is down, the console uses `DEFAULT_MCP_URL = "http://localhost:8765/mcp"`.
- **No new shared primitive.** The code snippet with Copy lives in `features/mcp/ui/CodeSnippet.tsx`. It moves to `shared/ui` on its second use (rule 1).
- **No primary button on the MCP screen.** The screen has no create flow, so the header has no Live Wire action.
- **The status route of the MCP server has no auth.** It binds to the same localhost address as `/mcp` and holds no secret.
