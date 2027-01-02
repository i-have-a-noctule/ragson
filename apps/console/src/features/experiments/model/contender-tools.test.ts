/**
 * The tools that a contender gives to its model, each on or off.
 *
 * Catches:
 * - a tool shown as usable after its setting was turned off
 * - a tool called missing before the files of the knowledge base load
 * - Classic RAG that lists a search tool its model does not have
 * - an index of table cards whose model looks unable to query the tables
 * - an index of rows as text, or a model without tools, that promises SQL
 * - a cost estimate that leaves out the table queries, or counts ones that can not run
 */
import { expect, test } from "vitest";
import type { StrategyParameterCatalog } from "@/features/strategies";
import { modelKeyOf } from "./contender-draft";
import { contenderToolsOf } from "./contender-tools";
import { extraTableQueryCalls } from "./run-plan";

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
const TURNED_OFF = "its setting is off";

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
	expect(
		contenderToolsOf(
			{ parameters, languageModel: null },
			catalog,
			assetRoutes,
			null,
			new Set(),
		),
	).toEqual([
		{
			name: "query_table",
			label: "Query a table",
			offReason,
			waitsForTableCard: false,
		},
	]);
});

test("the search tool shows only for RAG as a tool", () => {
	const names = contenderToolsOf(
		{ parameters: { context_delivery: "search_tool" }, languageModel: null },
		catalog,
		null,
		null,
		new Set(),
	).map((tool) => tool.name);
	expect(names).toEqual(["query_table", "search"]);
});

test.each([
	["the index holds table cards", "table_profiles", "tables", [null, true]],
	[
		"the index holds rows as text",
		"rows_as_text",
		"tables",
		["its index keeps the rows of a table as text", false],
	],
	["there is no table", "table_profiles", "documents", undefined],
] as const)(
	"an architecture with an index, when %s",
	(_case, tableHandling, route, expected) => {
		const [tool] = contenderToolsOf(
			{ parameters: {}, languageModel: null },
			{ ...catalog, uses_index: true },
			new Set([route]),
			tableHandling,
			new Set(),
		);
		expect(tool && [tool.offReason, tool.waitsForTableCard]).toEqual(expected);
	},
);

const model = { connection_id: "local", model: "small" };
test.each([
	["can call tools", new Set<string>(), 3],
	["can not call tools", new Set([modelKeyOf(model)]), 0],
])("the estimate of a model that %s", (_case, modelsWithoutTools, calls) => {
	const tools = contenderToolsOf(
		{ parameters: {}, languageModel: model },
		{ ...catalog, uses_index: true },
		new Set(["tables"] as const),
		"table_profiles",
		modelsWithoutTools,
	);
	expect(extraTableQueryCalls(tools, { max_table_queries: 3 })).toBe(calls);
});
