import { queryOptions } from "@tanstack/react-query";
import { api, dataOf } from "@/shared/api/client";
import { POLL_INTERVAL_MS } from "@/shared/api/polling";

export const MCP_STATUS_INTERVAL_MS = 30_000;

export const mcpKeys = {
	all: ["mcp"] as const,
	status: () => [...mcpKeys.all, "status"] as const,
};

// The MCP server pushes nothing, so a screen that waits for a first call asks again sooner.
export const mcpStatusQueryOptions = ({ waitingForHost = false } = {}) =>
	queryOptions({
		queryKey: mcpKeys.status(),
		queryFn: async () => dataOf(await api.GET("/mcp/status")),
		refetchInterval: waitingForHost ? POLL_INTERVAL_MS : MCP_STATUS_INTERVAL_MS,
	});
