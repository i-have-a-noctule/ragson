import { expect, test } from "vitest";

import { parseRecommendedRange, railBoundsOf } from "./parameter-range";
import type { ParameterSpec } from "./strategy-types";

const candidates: ParameterSpec = {
	name: "retriever_candidate_count",
	title: "Candidates per search",
	description: "",
	type: "integer",
	default: 20,
	minimum: 1,
	maximum: 100,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "20-50",
	sources: [],
	options: [],
};

const decay: ParameterSpec = {
	...candidates,
	name: "neighbor_score_decay",
	type: "number",
	default: 0.5,
	minimum: null,
	exclusive_minimum: 0,
	maximum: 1,
	recommended_range: "0.5",
};

const dropIrrelevant: ParameterSpec = {
	...candidates,
	name: "drop_irrelevant_passages",
	type: "boolean",
	default: true,
	minimum: null,
	maximum: null,
	recommended_range: "on",
};

test("parses ranges, single values and rejects words", () => {
	expect(parseRecommendedRange("3-10")).toEqual({ low: 3, high: 10 });
	expect(parseRecommendedRange("1.2-2.0")).toEqual({ low: 1.2, high: 2 });
	expect(parseRecommendedRange("60")).toEqual({ low: 60, high: 60 });
	expect(parseRecommendedRange("on")).toBeNull();
});

test("steps past an exclusive minimum and skips booleans", () => {
	expect(railBoundsOf(candidates)).toEqual({
		minimum: 1,
		maximum: 100,
		step: 1,
	});
	expect(railBoundsOf(decay)).toEqual({
		minimum: 0.05,
		maximum: 1,
		step: 0.05,
	});
	expect(railBoundsOf(dropIrrelevant)).toBeNull();
});
