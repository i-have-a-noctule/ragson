import { expect, test } from "vitest";

import { callCountText, effectiveValuesOf, modelCallsOf } from "./model-calls";
import type { ParameterSpec, StrategyParameterCatalog } from "./strategy-types";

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

const agentic: StrategyParameterCatalog = {
	strategy: "agentic",
	parameters: [maxIterations],
	available: true,
	unavailable_reason: null,
	label: "",
	short_label: "",
	description: "",
	pipeline: [],
};

test("counts one call per model stage for fixed pipelines", () => {
	const rerank = modelCallsOf("hybrid_bm25_rerank", {});
	expect(rerank.total).toBe(2);
	expect(rerank.isUpperBound).toBe(false);
	expect(rerank.calls.map((call) => [call.stageId, call.badge])).toEqual([
		["rerank", "call 1"],
		["answer", "call 2"],
	]);
	expect(callCountText(modelCallsOf("simple", {}))).toBe("1 call");
});

test("spreads agent turns over a call range and adds the forced answer as a bound", () => {
	const plan = modelCallsOf("agentic", { max_iterations: 5 });
	expect(plan.total).toBe(6);
	expect(plan.isUpperBound).toBe(true);
	expect(plan.calls.map((call) => call.badge)).toEqual(["calls 1-5", "call 6"]);
	expect(callCountText(plan)).toBe("up to 6 calls");
	expect(modelCallsOf("agentic", { max_iterations: 1 }).calls[0]?.badge).toBe(
		"call 1",
	);
});

test("reads overrides over defaults", () => {
	expect(effectiveValuesOf(agentic, {})).toEqual({ max_iterations: 5 });
	expect(
		effectiveValuesOf(agentic, { agentic: { max_iterations: 3 } }),
	).toEqual({ max_iterations: 3 });
});
