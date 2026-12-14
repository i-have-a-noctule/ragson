import { expect, test } from "vitest";

import {
	changedCountOf,
	isWithinBounds,
	overridesForStrategies,
	sanitizeOverrides,
	withoutStrategy,
} from "./parameter-overrides";
import type { ParameterSpec, StrategyParameterCatalog } from "./strategy-types";

const topK: ParameterSpec = {
	name: "top_k",
	title: "Top K",
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 20,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-10",
	sources: [],
	options: [],
};

const rerank: ParameterSpec = {
	...topK,
	name: "rerank",
	type: "boolean",
	default: false,
	minimum: null,
	maximum: null,
};

const answerStyle: ParameterSpec = {
	...topK,
	name: "answer_generator",
	type: "choice",
	default: "single_prompt",
	minimum: null,
	maximum: null,
	options: [
		{ value: "single_prompt", label: "Single prompt", description: "" },
		{ value: "cite_first", label: "Cite first", description: "" },
	],
};

const simpleCatalog: StrategyParameterCatalog = {
	strategy: "simple",
	parameters: [topK, rerank],
	available: true,
	unavailable_reason: null,
	label: "",
	short_label: "",
	description: "",
	pipeline: [],
};

test("checks bounds and whole numbers", () => {
	expect(isWithinBounds(topK, 3)).toBe(true);
	expect(isWithinBounds(topK, 0)).toBe(false);
	expect(isWithinBounds(topK, 21)).toBe(false);
	expect(isWithinBounds(topK, 2.5)).toBe(false);
	expect(isWithinBounds(topK, Number.NaN)).toBe(false);
	expect(
		isWithinBounds({ ...topK, exclusive_minimum: 1, minimum: null }, 1),
	).toBe(false);
});

test("keeps valid overrides that differ from the default", () => {
	const stored = {
		simple: { top_k: 8, rerank: false, unknown: 1 },
		agentic: { max_iterations: 3 },
	};
	expect(sanitizeOverrides(stored, [simpleCatalog])).toEqual({
		simple: { top_k: 8 },
	});
});

test("drops a strategy whose values are all invalid", () => {
	expect(
		sanitizeOverrides({ simple: { top_k: 500, rerank: "yes" } }, [
			simpleCatalog,
		]),
	).toEqual({});
});

test("selects overrides for the chosen strategies only", () => {
	const overrides = { simple: { top_k: 8 }, agentic: { max_iterations: 3 } };
	expect(overridesForStrategies(overrides, ["simple", "hybrid_bm25"])).toEqual({
		simple: { top_k: 8 },
	});
	expect(withoutStrategy(overrides, "simple")).toEqual({
		agentic: { max_iterations: 3 },
	});
});

test("counts the changed parameters of a strategy", () => {
	expect(changedCountOf({ simple: { top_k: 8 } }, "simple")).toBe(1);
	expect(changedCountOf({}, "simple")).toBe(0);
});

test("keeps a stored choice only when the catalog still offers it", () => {
	const choiceCatalog: StrategyParameterCatalog = {
		...simpleCatalog,
		parameters: [answerStyle],
	};

	expect(
		sanitizeOverrides({ simple: { answer_generator: "cite_first" } }, [
			choiceCatalog,
		]),
	).toEqual({ simple: { answer_generator: "cite_first" } });
	expect(
		sanitizeOverrides({ simple: { answer_generator: "retired" } }, [
			choiceCatalog,
		]),
	).toEqual({});
});
