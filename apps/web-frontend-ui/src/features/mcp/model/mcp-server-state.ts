import type { McpServerState } from "./mcp-types";

export const SERVER_STATE_LABELS: Record<McpServerState, string> = {
	running: "Running",
	unreachable: "Unreachable",
};
