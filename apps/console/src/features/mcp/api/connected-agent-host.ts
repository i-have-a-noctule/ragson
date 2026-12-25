import { useQuery } from "@tanstack/react-query";
import { connectedHostsOf, hostConnectionsOf } from "../model/host-connection";
import type { McpHost } from "../model/mcp-hosts";
import { mcpStatusQueryOptions } from "./mcp-queries";

/** The agent with the latest call; null while the status loads or when none ever called. */
export function useConnectedAgentHost(): McpHost | null {
	const status = useQuery(mcpStatusQueryOptions());
	const [latest] = connectedHostsOf(hostConnectionsOf(status.data));
	return latest?.host ?? null;
}
