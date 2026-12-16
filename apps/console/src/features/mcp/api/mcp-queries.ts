import { queryOptions } from "@tanstack/react-query";
import { api, dataOf } from "@/shared/api/client";
import { POLL_INTERVAL_MS } from "@/shared/api/polling";

const MCP_STATUS_INTERVAL_MS = 30_000;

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

/** For the welcome screen, which only waits: a user can need many minutes to restart an agent. */
export const agentStepQueryOptions = () =>
	queryOptions({
		...mcpStatusQueryOptions(),
		refetchInterval: ({ state }) =>
			state.data?.agent_step === "connected"
				? MCP_STATUS_INTERVAL_MS
				: POLL_INTERVAL_MS,
	});
