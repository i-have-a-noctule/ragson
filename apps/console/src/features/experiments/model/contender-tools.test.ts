/**
 * The tools that a contender gives to its model, each on or off.
 *
 * Catches:
 * - a tool shown as usable after its setting was turned off
 * - a tool called missing before the files of the knowledge base load
 * - Classic RAG that lists a search tool its model does not have
 */
import { expect, test } from "vitest";
import type { StrategyParameterCatalog } from "@/features/strategies";
import { contenderToolsOf } from "./contender-tools";

const setting = {
	title: "",
	description: "",
	recommended_range: "",
	options: [],
	sources: [],
};
const catalog: StrategyParameterCatalog = {
	strategy: "just_grep",
	label: "",
	short_label: "",
	description: "",
	pipeline: [],
	parameters: [
		{
			...setting,
			name: "query_table_tool",
			type: "boolean",
			default: true,
		},
		{
			...setting,
			name: "context_delivery",
			type: "choice",
			default: "retrieved_context",
		},
	],
	agent_tools: [
		{
			name: "query_table",
			label: "Query a table",
			description: "",
			enabled_by: { parameter: "query_table_tool", equals: true },
			need: "tables",
		},
		{
			name: "search",
			label: "Search",
			description: "",
			enabled_by: { parameter: "context_delivery", equals: "search_tool" },
		},
	],
	uses_index: false,
	available: true,
};

const NO_TABLES = "this knowledge base has no tables";
const TURNED_OFF = "turned off in the settings of this contender";

test.each([
	["its files are still loading", {}, null, null],
	["it holds a table", {}, new Set(["tables"] as const), null],
	["it holds no table", {}, new Set(["documents"] as const), NO_TABLES],
	[
		"its setting is off",
		{ query_table_tool: false },
		new Set(["tables"] as const),
		TURNED_OFF,
	],
])("query_table when %s", (_case, parameters, assetRoutes, offReason) => {
	expect(contenderToolsOf({ parameters }, catalog, assetRoutes)).toEqual([
		{ name: "query_table", label: "Query a table", offReason },
	]);
});

test("the search tool shows only for RAG as a tool", () => {
	const names = contenderToolsOf(
		{ parameters: { context_delivery: "search_tool" } },
		catalog,
		null,
	).map((tool) => tool.name);
	expect(names).toEqual(["query_table", "search"]);
});
