import type { McpToolEffect } from "./mcp-types";

export const TOOL_EFFECT_LABELS: Record<McpToolEffect, string> = {
	read_only: "Read only",
	creates: "Creates",
	changes: "Changes",
	destructive: "Deletes",
};
