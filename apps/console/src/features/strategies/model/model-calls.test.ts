import { expect, test } from "vitest";

import {
	callCountText,
	effectiveValuesOf,
	modelCallsOf,
	searchRunsOf,
} from "./model-calls";
import type {
	ParameterSpec,
	PipelineStage,
	StrategyParameterCatalog,
} from "./strategy-types";

const stage = (
	id: string,
	modelCall: PipelineStage["model_call"] = null,
): PipelineStage => ({
	id,
	label: id,
	kind: modelCall ? "model" : "retrieval",
	model_call: modelCall,
	parameter_names: [],
});

const answer = stage("answer", { role: "once", does: "Answers." });

const maxIterations: ParameterSpec = {
	name: "max_iterations",
	title: "Maximum agent turns",
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 15,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-6",
	sources: [],
	options: [],
};

const catalogOf = (
	strategy: StrategyParameterCatalog["strategy"],
	pipeline: PipelineStage[][],
	parameters: ParameterSpec[] = [],
): StrategyParameterCatalog => ({
	strategy,
	parameters,
	available: true,
	unavailable_reason: null,
	label: strategy,
	short_label: strategy,
	description: "",
	pipeline,
});

const simple = catalogOf("simple", [[stage("vector")], [answer]]);
const rerank = catalogOf("hybrid_bm25_rerank", [
	[stage("vector"), stage("bm25")],
	[stage("rerank", { role: "once", does: "Reorders." })],
	[answer],
]);
const agentic = catalogOf(
	"agentic",
	[
		[
			stage("agent", {
				role: "per_turn",
				does: "Calls a tool.",
				repeats_parameter: "max_iterations",
			}),
		],
		[stage("tools")],
		[stage("answer", { role: "at_turn_cap", does: "Answers at the cap." })],
	],
	[maxIterations],
);

test("counts one call per model stage for fixed pipelines", () => {
	const rerankPlan = modelCallsOf(rerank, {});
	expect(rerankPlan.total).toBe(2);
	expect(rerankPlan.isUpperBound).toBe(false);
	expect(rerankPlan.calls.map((call) => [call.stageId, call.badge])).toEqual([
		["rerank", "call 1"],
		["answer", "call 2"],
	]);
	expect(callCountText(modelCallsOf(simple, {}))).toBe("1 call");
});

test("spreads agent turns over a call range and adds the forced answer as a bound", () => {
	const plan = modelCallsOf(agentic, { max_iterations: 5 });
	expect(plan.total).toBe(6);
	expect(plan.isUpperBound).toBe(true);
	expect(plan.calls.map((call) => call.badge)).toEqual(["calls 1-5", "call 6"]);
	expect(callCountText(plan)).toBe("up to 6 calls");
	expect(modelCallsOf(agentic, { max_iterations: 1 }).calls[0]?.badge).toBe(
		"call 1",
	);
});

test("reads overrides over defaults", () => {
	expect(effectiveValuesOf(agentic, {})).toEqual({ max_iterations: 5 });
	expect(
		effectiveValuesOf(agentic, { agentic: { max_iterations: 3 } }),
	).toEqual({ max_iterations: 3 });
});

test("the answer of a search tool contender is one call per search and one to answer", () => {
	const plan = modelCallsOf(simple, {
		context_delivery: "search_tool",
		max_searches: 3,
	});

	expect(plan.total).toBe(4);
	expect(plan.isUpperBound).toBe(true);
	expect(modelCallsOf(simple, { context_delivery: "inject" }).total).toBe(1);
});

test("in tool mode each search repeats the model calls before the answer", () => {
	const plan = modelCallsOf(rerank, {
		context_delivery: "search_tool",
		max_searches: 3,
	});

	expect(plan.total).toBe(3 + 4);
	expect(searchRunsOf({ context_delivery: "inject", max_searches: 3 })).toBe(1);
});

test("a fact filter that is off makes no call", () => {
	const catalog = catalogOf("entity_graph", [
		[stage("fact_filter", { role: "once", does: "Filters." })],
		[answer],
	]);

	expect(modelCallsOf(catalog, { fact_filter: true }).total).toBe(2);
	expect(modelCallsOf(catalog, { fact_filter: false }).total).toBe(1);
});
