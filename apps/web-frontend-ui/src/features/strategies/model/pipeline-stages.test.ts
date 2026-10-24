import { expect, test } from "vitest";

import {
	STRATEGY_PIPELINES,
	settingCountOf,
	stageLabelsOf,
	stageParameters,
} from "./pipeline-stages";
import type { ParameterSpec, StrategyParameterCatalog } from "./strategy-types";

const spec = (name: string): ParameterSpec => ({
	name,
	title: name,
	description: "",
	type: "integer",
	default: 1,
	minimum: 1,
	maximum: 10,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "1-5",
	sources: [],
});

const hybrid: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	parameters: [
		spec("top_k"),
		spec("bm25_length_normalization"),
		spec("retriever_candidate_count"),
		spec("added_by_backend"),
	],
	available: true,
	unavailable_reason: null,
};

const names = (specs: ParameterSpec[]) => specs.map((each) => each.name);

test("shows every parameter when no stage is selected", () => {
	expect(stageParameters(hybrid, null)).toHaveLength(4);
});

test("filters to a stage and keeps parameters the map does not know", () => {
	expect(names(stageParameters(hybrid, "bm25"))).toEqual([
		"bm25_length_normalization",
		"retriever_candidate_count",
		"added_by_backend",
	]);
	expect(names(stageParameters(hybrid, "answer"))).toEqual([
		"top_k",
		"added_by_backend",
	]);
});

test("counts only the stage settings the catalog has", () => {
	const [searchColumn] = STRATEGY_PIPELINES.hybrid_bm25;
	const bm25Stage = searchColumn?.find((stage) => stage.id === "bm25");
	expect(bm25Stage && settingCountOf(hybrid, bm25Stage)).toBe(2);
});

test("names every stage a parameter belongs to", () => {
	expect(stageLabelsOf("hybrid_bm25", "retriever_candidate_count")).toEqual([
		"vector",
		"bm25",
	]);
	expect(stageLabelsOf("simple", "unknown")).toEqual([]);
});
