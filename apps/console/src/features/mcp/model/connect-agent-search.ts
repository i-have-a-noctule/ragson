import { z } from "zod";
import { MCP_HOST_IDS } from "./mcp-hosts";

export const INSTALL_WAYS = ["manual", "prompt"] as const;

export type InstallWay = (typeof INSTALL_WAYS)[number];

/** No host is the first step, the list of agents. */
export const connectAgentSearchSchema = z.object({
	host: z.enum(MCP_HOST_IDS).optional().catch(undefined),
	way: z.enum(INSTALL_WAYS).optional().catch(undefined),
});

export type ConnectAgentSearch = z.infer<typeof connectAgentSearchSchema>;
