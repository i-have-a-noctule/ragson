import { z } from "zod";
import { MCP_HOST_IDS, type McpHost } from "./mcp-hosts";

export const INSTALL_WAYS = ["manual", "prompt"] as const;

export type InstallWay = (typeof INSTALL_WAYS)[number];

/** No host is the first step, the list of agents. */
export const connectAgentSearchSchema = z.object({
	host: z.enum(MCP_HOST_IDS).optional().catch(undefined),
	way: z.enum(INSTALL_WAYS).optional().catch(undefined),
});

export type ConnectAgentSearch = z.infer<typeof connectAgentSearchSchema>;

/** The prompt is the first choice: the agent installs and tests Ragson by itself. */
export const installWayOf = (
	host: McpHost,
	way: InstallWay | undefined,
): InstallWay => (host.installsFromPrompt ? (way ?? "prompt") : "manual");
