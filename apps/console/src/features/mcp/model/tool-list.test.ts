import { expect, test } from "vitest";
import type { McpToolStatus } from "./mcp-types";
import { toolsMatching } from "./tool-list";

const tool = (name: string, description: string): McpToolStatus => ({
	name,
	description,
	effect: "read_only",
});

const TOOLS = [
	tool("get_experiment", "Read one experiment."),
	tool("list_testsets", "List the testsets."),
	tool("get_duel", "Read the cases of one experiment pairing."),
];

test("a search keeps the tools whose name or description holds the text", () => {
	expect(
		toolsMatching(TOOLS, " Experiment ").map((matched) => matched.name),
	).toEqual(["get_experiment", "get_duel"]);
	expect(toolsMatching(TOOLS, "")).toHaveLength(3);
});
