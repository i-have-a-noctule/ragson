import { expect, test } from "vitest";

import { ledgerOf, summaryOf } from "./parameter-summary";
import type { ParameterSpec, StrategyParameterCatalog } from "./strategy-types";

const topK: ParameterSpec = {
	name: "top_k",
	title: "Passages per answer",
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 20,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-10",
	sources: [],
};

const futureSetting: ParameterSpec = {
	...topK,
	name: "future_setting",
	title: "Future setting",
	type: "boolean",
	default: false,
	minimum: null,
	maximum: null,
};

const catalog = (
	strategy: StrategyParameterCatalog["strategy"],
	parameters: ParameterSpec[],
): StrategyParameterCatalog => ({
	strategy,
	parameters,
	available: true,
	unavailable_reason: null,
});

test("summarises current values with short names and marks changes", () => {
	expect(
		summaryOf(catalog("simple", [topK, futureSetting]), {
			simple: { top_k: 8 },
		}),
	).toEqual([
		{ parameterName: "top_k", text: "passages 8", isModified: true },
		{
			parameterName: "future_setting",
			text: "future setting off",
			isModified: false,
		},
	]);
});

test("lists every change in strategy order with its default", () => {
	const catalogs = [catalog("agentic", [topK]), catalog("simple", [topK])];
	expect(
		ledgerOf(catalogs, { agentic: { top_k: 3 }, simple: { top_k: 8 } }),
	).toEqual([
		{
			strategy: "simple",
			strategyLabel: "Simple",
			parameterName: "top_k",
			title: "Passages per answer",
			defaultText: "5",
			valueText: "8",
		},
		{
			strategy: "agentic",
			strategyLabel: "Agentic",
			parameterName: "top_k",
			title: "Passages per answer",
			defaultText: "5",
			valueText: "3",
		},
	]);
	expect(ledgerOf(catalogs, {})).toEqual([]);
});
