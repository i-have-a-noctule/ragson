# Console shell: Agents group, rail signal and top bar LED

| | |
|---|---|
| **What changes** | The sidebar gets the Agents group with MCP. The MCP item shows a live status line, and the top bar shows an MCP LED. |
| **Who notices** | The console user, on every screen. |
| **Files** | 0 new · 7 edited · 0 deleted |
| **Depends on** | [Console `mcp` feature](../03-frontend-mcp-feature/spec.md), [The MCP screen](../04-mcp-screen/spec.md) |

## Today → Proposed

**Today.** The sidebar has three groups and six sections. The top bar shows API, Models and Storage.

**Proposed.** A fourth group, Agents, holds MCP (shortcut `7`). Its status line reads "2 active", "No agent active" or "Server unreachable". The top bar adds `MCP` or `MCP 2` with a violet, hollow or Coral LED.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/app/shell/sections.ts` | `EDIT` | `+11 −2` | Adds `/mcp`, the `Agents` group and the MCP entry. |
| `apps/web-frontend-ui/src/app/shell/console-signals.ts` | `EDIT` | `~+40 −0` | Adds `mcpSignal(summary)`, `mcpHealth(summary)` and `McpHealth`. |
| `apps/web-frontend-ui/src/app/shell/useConsoleSignals.ts` | `EDIT` | `~+7 −0` | Reads `mcpStatusQueryOptions()`, sets `signals["/mcp"]` and returns `mcpHealth`. |
| `apps/web-frontend-ui/src/app/shell/AppShell.tsx` | `EDIT` | `~+2 −1` | Passes `mcpHealth` to `WorkspaceBar`. |
| `apps/web-frontend-ui/src/app/shell/WorkspaceBar.tsx` | `EDIT` | `+12 −1` | Adds the `mcpHealth` prop and the MCP `HealthLed`. |
| `DESIGN.md` | `EDIT` | `~+5 −3` | Seven level 1 sections, the Agents group, the `Bot` icon and the MCP row of the map. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+5 −2` | `routes/mcp.tsx`, `features/mcp`, the domain map row and the feature order. |

## What the user sees

```text
BEFORE                                   AFTER
┌ CONFIGURE ─────────────┐               ┌ CONFIGURE ─────────────┐
│ ⚙ Architectures   12 ● │               │ ⚙ Architectures   12 ● │
│ ⏚ Models         3/3 ● │               │ ⏚ Models         3/3 ● │
│ ▤ Storage        4/4 ● │               │ ▤ Storage        4/4 ● │
└────────────────────────┘               │ AGENTS                 │
                                         │ 🤖 MCP             1 ● │
                                         │    1 active            │
                                         └────────────────────────┘
API ● Models 3/3 ● Storage 4/4 ●  ⌘      API ● Models 3/3 ● Storage 4/4 ● MCP 1 ●  ⌘
Six sections, three LEDs                 The MCP item and LED read the same status
```

## Steps

### Unit 7 — `feat(shell): add the agents group with the mcp status`

- [ ] **1. Add the MCP section.** Extend `SectionPath` and `SectionGroup`, then append the MCP entry after Storage.
    - *Done when* key `7` opens `/mcp`, and the command palette lists MCP under Go to.
- [ ] **2. Add the MCP signal and health.** Map `McpSummary` to a `SectionSignal` and to the top bar LED. Use the Contracts table.
    - *Done when* an unreachable server gives `level: "alert"` with `attention: true`.
- [ ] **3. Feed the shell.** Read `mcpStatusQueryOptions()` in `useConsoleSignals`. Return `mcpHealth: null` until the first answer.
    - *Done when* the sidebar and the top bar change within 30 s after `make dev-mcp` stops.
- [ ] **4. Draw the LED.** Pass `mcpHealth` through `AppShell` to `WorkspaceBar`, after the Storage LED.
    - *Done when* the top bar reads `MCP 1` with a violet LED while Claude Code is active.
- [ ] **5. Update the two contract documents.** `DESIGN.md` and `project-architecture.md` name seven level 1 sections and the `mcp` feature. The project rules require this in the same change.
    - *Done when* no sentence in either file says "six sections".

> [!WARNING]
> Keep the `mcp` feature free of imports from other features. The shell imports it, and the feature order of rule 4 puts `mcp` with `strategies, health, providers`.

## UI checks (CLAUDE.md)

| Check | Result |
|---|---|
| Earned containers | No new frame. The rail item and the LED reuse the existing classes. |
| Button ladder | No new button. |
| Navigation levels | MCP is a level 1 section of the Agents group. |
| Predictability | One name, "MCP", in the rail, the breadcrumb, the palette, the header and the LED. One icon, `Bot`, everywhere. The LED and the rail read the same `activity` from the server. Coral only for an unreachable server. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/app/shell/sections.ts`

```diff
--- a/apps/web-frontend-ui/src/app/shell/sections.ts
+++ b/apps/web-frontend-ui/src/app/shell/sections.ts
@@ -1,2 +1,3 @@
 import {
+	Bot,
 	Database,
@@ -16,4 +17,5 @@ export type SectionPath =
 	| "/providers"
-	| "/infrastructure";
+	| "/infrastructure"
+	| "/mcp";
 
-export type SectionGroup = "Run" | "Data" | "Configure";
+export type SectionGroup = "Run" | "Data" | "Configure" | "Agents";
@@ -76,4 +78,12 @@ export const SECTIONS: SectionInfo[] = [
 		shortcutKey: "6",
 		Icon: Server,
 	},
+	{
+		path: "/mcp",
+		label: "MCP",
+		description: "Connect coding agents",
+		group: "Agents",
+		shortcutKey: "7",
+		Icon: Bot,
+	},
 ];
```

### `apps/web-frontend-ui/src/app/shell/WorkspaceBar.tsx`

```diff
--- a/apps/web-frontend-ui/src/app/shell/WorkspaceBar.tsx
+++ b/apps/web-frontend-ui/src/app/shell/WorkspaceBar.tsx
@@ -1,2 +1,3 @@
 import {
+	Bot,
 	ChevronRight,
@@ -14,3 +15,3 @@
 import { useSidebar } from "@/shared/ui/sidebar";
-import type { SignalLevel } from "./console-signals";
+import type { McpHealth, SignalLevel } from "./console-signals";
 import { SECTION_RAIL_ID } from "./SectionRail";
@@ -27,3 +28,4 @@ interface WorkspaceBarProps {
 	modelsHealth: ConnectionsHealth | null;
 	storageHealth: ConnectionsHealth | null;
+	mcpHealth: McpHealth | null;
 	onOpenSearch: () => void;
@@ -63,3 +65,4 @@ export function WorkspaceBar({
 	modelsHealth,
 	storageHealth,
+	mcpHealth,
 	onOpenSearch,
@@ -119,3 +122,11 @@ export function WorkspaceBar({
 					/>
 				)}
+				{mcpHealth && (
+					<HealthLed
+						Icon={Bot}
+						label={mcpHealth.label}
+						detail={mcpHealth.detail}
+						level={mcpHealth.level}
+					/>
+				)}
 			</ul>
```

### `apps/web-frontend-ui/src/app/shell/console-signals.ts`

```ts
export interface McpHealth {
	label: string;
	detail: string;
	level: SignalLevel;
}

export function mcpSignal(summary: McpSummary): SectionSignal {
	if (summary.serverState === "unreachable")
		return { line: "Server unreachable", level: "alert", count: "", attention: true };
	if (summary.activeHosts > 0)
		return { line: `${summary.activeHosts} active`, level: "ok", count: String(summary.activeHosts), attention: true };
	return { line: "No agent active", level: "idle", count: "0", attention: false };
}

export function mcpHealth(summary: McpSummary): McpHealth { ... }
```

### `apps/web-frontend-ui/src/app/shell/useConsoleSignals.ts`

```ts
const mcp = useQuery(mcpStatusQueryOptions());
// ...after the storage signal
const mcpSummary = mcp.data ? mcpSummaryOf(mcp.data) : null;
if (mcpSummary) signals["/mcp"] = mcpSignal(mcpSummary);
// ...in the returned object
mcpHealth: mcpSummary ? mcpHealth(mcpSummary) : null,
```

> [!DECISION]
> The shell reads the same status query as the MCP screen. One fetch every 30 s feeds the rail, the LED and the screen.

## Contracts

| State | Rail line | Rail level | Top bar label | Top bar detail | LED |
|---|---|---|---|---|---|
| Server unreachable | Server unreachable | `alert` | `MCP` | MCP server unreachable | Coral |
| Running, N active hosts | N active | `ok` | `MCP N` | MCP server running, N agents active | Violet |
| Running, no active host | No agent active | `idle` | `MCP` | MCP server running, no agent in the last 15 min | Hollow ring |
| No answer yet | description | none | hidden | hidden | hidden |
