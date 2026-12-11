# Console `mcp` feature: query and model

| | |
|---|---|
| **What changes** | The console gets a `features/mcp` folder with the status query, the host catalog, the host match and the example prompts. |
| **Who notices** | Nobody yet. The screen (module 04) and the shell (module 05) read it. |
| **Files** | 9 new · 0 edited · 0 deleted |
| **Depends on** | [rag_server MCP status API](../02-server-mcp-status-api/spec.md) |

## Today → Proposed

**Today.** The console has no MCP code. `schema.gen.ts` holds `McpStatus` after module 02, and nothing reads it.

**Proposed.** `mcpStatusQueryOptions` polls `GET /mcp/status`. Pure model files describe nine hosts, match raw client names to hosts, and hold the curated prompts.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/mcp/model/mcp-types.ts` | `NEW` | `~+12` | Aliases of `McpStatus`, `McpClientStatus`, `McpToolStatus`. |
| `apps/web-frontend-ui/src/features/mcp/model/mcp-hosts.ts` | `NEW` | `~+190` | `MCP_HOSTS`: label, logo, client names, setup steps and docs link of each host. |
| `apps/web-frontend-ui/src/features/mcp/model/install-links.ts` | `NEW` | `~+25` | `cursorInstallLink(mcpUrl)`, `vscodeInstallLink(mcpUrl)`. |
| `apps/web-frontend-ui/src/features/mcp/model/host-connection.ts` | `NEW` | `~+60` | `hostConnectionsOf(status)`: Active, Seen or Never per host. `mcpSummaryOf(status)` for the shell. |
| `apps/web-frontend-ui/src/features/mcp/model/example-prompts.ts` | `NEW` | `~+110` | `EXAMPLE_PROMPT_GROUPS` and `TEST_PROMPT`. |
| `apps/web-frontend-ui/src/features/mcp/model/time-ago.ts` | `NEW` | `~+25` | `formatTimeAgo(iso, now)`: "just now", "2 min ago", "3 h ago", "2 days ago". |
| `apps/web-frontend-ui/src/features/mcp/model/mcp-search.ts` | `NEW` | `~+25` | `MCP_TABS`, `mcpSearchSchema` (`tab`, `host`). |
| `apps/web-frontend-ui/src/features/mcp/api/mcp-queries.ts` | `NEW` | `~+30` | `mcpKeys`, `mcpStatusQueryOptions`. |
| `apps/web-frontend-ui/src/features/mcp/index.ts` | `NEW` | `~+15` | The public surface of the feature. |

## Steps

### Unit 4 — `feat(mcp): add the mcp status query and host catalog`

- [ ] **1. Add the wire aliases and the search schema.** `tab` is `connect`, `examples` or `tools`. `host` is an `McpHostId`. Both use `.optional().catch(undefined)`.
    - *Done when* `/mcp?tab=nope&host=nope` parses to `{}`.
- [ ] **2. Add the host catalog.** Write one entry per host with the snippets of the Contracts section.
    - *Done when* every snippet builds with `http://localhost:8765/mcp` and contains the URL once.
- [ ] **3. Add the install links.** Cursor uses a base64 config. VS Code uses URL-encoded JSON.
    - *Done when* the Cursor link decodes back to `{"url":"http://localhost:8765/mcp"}`.
- [ ] **4. Add the host match.** Match `client_name` case-insensitively against `clientNames`. An unmatched client goes to `other`, with its raw name.
    - *Done when* `claude-code` maps to Claude Code, and `my-agent` maps to Other with the name `my-agent`.
- [ ] **5. Add the example prompts.** Write the six groups of the Contracts section. Every prompt names the tools it uses.
    - *Done when* every tool name in `EXAMPLE_PROMPT_GROUPS` exists in the tool list of `ragson_agent`.
- [ ] **6. Add the relative time format.** `shared/lib/format.ts` has no relative format, so `formatTimeAgo` stays in the feature until a second use (rule 1).
    - *Done when* 90 seconds before now reads "1 min ago".
- [ ] **7. Add the status query.** Poll every 2 s while a host waits for its first call, else every 30 s.
    - *Done when* `pnpm check` and `pnpm test` pass.

> [!WARNING]
> Confirm each `clientNames` value with a real connection before you ship. The values in the Contracts section are the best known names, and some hosts change them between releases.

> [!WARNING]
> Verify each snippet against the current docs of the host. Claude Desktop and Zed may need `mcp-remote` for an HTTP server.

> [!NOTE]
> Rule 12 applies: each non-trivial `model/` file gets its Vitest file beside it.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/mcp/api/mcp-queries.ts` (new)

```ts
export const MCP_STATUS_INTERVAL_MS = 30_000;

export const mcpKeys = { all: ["mcp"] as const, status: () => [...mcpKeys.all, "status"] as const };

export const mcpStatusQueryOptions = ({ waitingForHost = false } = {}) =>
	queryOptions({
		queryKey: mcpKeys.status(),
		queryFn: async () => dataOf(await api.GET("/mcp/status")),
		// The server keeps no push channel, so the screen asks again while a host has not called yet.
		refetchInterval: waitingForHost ? FAST_POLL_INTERVAL_MS : MCP_STATUS_INTERVAL_MS,
	});
```

> [!DECISION]
> One query key for the shell and the screen. The screen observer passes `waitingForHost`, so only an open Connect tab polls fast.

### `apps/web-frontend-ui/src/features/mcp/model/host-connection.ts` (new)

```ts
export type HostConnectionState = "active" | "seen" | "never";

export interface HostConnection {
	host: McpHost;
	state: HostConnectionState;
	clients: McpClientStatus[];   // Other can hold several raw names
	lastCallAt: string | null;
}

export function hostConnectionsOf(status: McpStatus | undefined): HostConnection[] { ... }

export interface McpSummary {
	serverState: McpStatus["server_state"];
	activeHosts: number;
	knownHosts: number;
}

export function mcpSummaryOf(status: McpStatus): McpSummary { ... }
```

### `apps/web-frontend-ui/src/features/mcp/model/install-links.ts` (new)

```ts
const SERVER_NAME = "ragson";

export const cursorInstallLink = (mcpUrl: string) =>
	`cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${btoa(JSON.stringify({ url: mcpUrl }))}`;

export const vscodeInstallLink = (mcpUrl: string) =>
	`vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: SERVER_NAME, type: "http", url: mcpUrl }))}`;
```

## Contracts

```ts
export type McpHostId =
	| "claude-code" | "claude-desktop" | "cursor" | "vscode" | "windsurf"
	| "codex" | "gemini-cli" | "zed" | "other";

export type McpSetupStep =
	| { kind: "command"; title: string; command: (mcpUrl: string) => string }
	| { kind: "config"; title: string; filePath: string; language: "json" | "toml"; snippet: (mcpUrl: string) => string };

export interface McpHost {
	id: McpHostId;
	label: string;
	logo: BrandLogoAsset | null;        // null: the UI draws the lucide Cable icon
	clientNames: readonly string[];      // lowercase clientInfo.name values
	setup: readonly McpSetupStep[];
	installLink?: (mcpUrl: string) => string;
	installLabel?: string;               // "Add to Cursor", "Add to VS Code"
	docsUrl: string;
}

export interface ExamplePrompt { text: string; tools: readonly string[] }
export interface ExamplePromptGroup { id: string; title: string; icon: LucideIcon; prompts: readonly ExamplePrompt[] }
export const TEST_PROMPT = "Give me the main capabilities of the Ragson MCP";
```

Host table (`{url}` is `McpStatus.mcp_url`):

| Host | Logo | `clientNames` (verify) | Setup |
|---|---|---|---|
| Claude Code | `anthropic` | `claude-code` | Command: `claude mcp add --transport http ragson {url}` |
| Claude Desktop | `anthropic` | `claude-ai` | Config `claude_desktop_config.json`: `{"mcpServers":{"ragson":{"command":"npx","args":["-y","mcp-remote","{url}"]}}}` |
| Cursor | `cursor` | `cursor-vscode` | Install link, or config `~/.cursor/mcp.json`: `{"mcpServers":{"ragson":{"url":"{url}"}}}` |
| VS Code (Copilot) | `vscode` | `visual studio code`, `visual studio code - insiders` | Install link, or command: `code --add-mcp '{"name":"ragson","type":"http","url":"{url}"}'` |
| Windsurf | `windsurf` | `windsurf-client` | Config `~/.codeium/windsurf/mcp_config.json`: `{"mcpServers":{"ragson":{"serverUrl":"{url}"}}}` |
| Codex CLI | `openai` | `codex-mcp-client` | Command: `codex mcp add ragson --url {url}` |
| Gemini CLI | `gemini` | `gemini-cli-mcp-client` | Command: `gemini mcp add --transport http ragson {url}` |
| Zed | `zed` | `zed` | Config `settings.json`: `{"context_servers":{"ragson":{"url":"{url}"}}}` |
| Other MCP host | none | every unmatched name | Config: `{"mcpServers":{"ragson":{"type":"http","url":"{url}"}}}` |

Example prompt groups (tool names exist in `ragson_agent/mcp/tools`):

| Group | Prompt | Tools |
|---|---|---|
| Get started | "Check that Ragson is ready and tell me what is missing." | `get_status` |
| Build a knowledge base | "Create a knowledge base from the files in my inbox and build its default index." | `list_inbox_files`, `create_knowledge_base_draft`, `publish_knowledge_base_draft`, `build_index` |
| Make a testset | "Generate a 20-question testset for the Support docs knowledge base." | `generate_testset`, `get_testset_generation` |
| Compare architectures | "Compare simple, hybrid BM25 and hybrid with rerank on my latest testset." | `list_architectures`, `create_experiment` |
| Compare architectures | "Sweep top_k over 3, 5, 8 and 12 on the hybrid baseline." | `create_parameter_sweep` |
| Read results | "Which contender won my last experiment, and why did it lose cases?" | `get_experiment`, `list_experiment_cases`, `get_duel` |
| Tune models | "Which models does each role use, and which local models are downloaded?" | `get_role_defaults`, `list_local_models` |
