import { z } from "zod";
import { MCP_HOST_IDS } from "./mcp-hosts";

export const MCP_TABS = ["connect", "capabilities"] as const;

export type McpTab = (typeof MCP_TABS)[number];

export const DEFAULT_MCP_TAB: McpTab = "connect";

// The tabs that Capabilities replaced, so an old link still opens it.
const RETIRED_TABS: readonly unknown[] = ["examples", "tools"];

const currentTabOf = (tab: unknown) =>
	RETIRED_TABS.includes(tab) ? "capabilities" : tab;

export const mcpSearchSchema = z.object({
	tab: z.preprocess(currentTabOf, z.enum(MCP_TABS).optional()).catch(undefined),
	/** The connected agent to show. */
	agent: z.enum(MCP_HOST_IDS).optional().catch(undefined),
	/** The agent to connect. */
	host: z.enum(MCP_HOST_IDS).optional().catch(undefined),
});

export type McpSearch = z.infer<typeof mcpSearchSchema>;
