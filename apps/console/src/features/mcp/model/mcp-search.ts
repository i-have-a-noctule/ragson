import { z } from "zod";
import { MCP_HOST_IDS } from "./mcp-hosts";

export const MCP_TABS = ["connect", "examples", "tools"] as const;

export type McpTab = (typeof MCP_TABS)[number];

export const DEFAULT_MCP_TAB: McpTab = "connect";

export const mcpSearchSchema = z.object({
	tab: z.enum(MCP_TABS).optional().catch(undefined),
	host: z.enum(MCP_HOST_IDS).optional().catch(undefined),
});

export type McpSearch = z.infer<typeof mcpSearchSchema>;
