import type { McpToolEffect, McpToolStatus } from "./mcp-types";

export const TOOL_EFFECT_LABELS: Record<McpToolEffect, string> = {
	read_only: "Read only",
	creates: "Creates",
	changes: "Changes",
	destructive: "Deletes",
};

const TOOL_EFFECT_ORDER: readonly McpToolEffect[] = [
	"read_only",
	"creates",
	"changes",
	"destructive",
];

export const toolEffectRank = (effect: McpToolEffect) =>
	TOOL_EFFECT_ORDER.indexOf(effect);

export function toolsMatching(
	tools: readonly McpToolStatus[],
	searchText: string,
): McpToolStatus[] {
	const searchTerm = searchText.trim().toLowerCase();
	if (!searchTerm) return [...tools];
	return tools.filter(
		(tool) =>
			tool.name.toLowerCase().includes(searchTerm) ||
			tool.description.toLowerCase().includes(searchTerm),
	);
}
