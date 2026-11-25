import { expect, test } from "vitest";

import {
	architecturePanelSpan,
	columnParameters,
	pipelineSummaryOf,
	unstagedParameters,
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

test("lists each column's settings once, even when two stages share one", () => {
	expect(columnParameters(hybrid).map(names)).toEqual([
		["bm25_length_normalization", "retriever_candidate_count"],
		[],
		["top_k"],
	]);
});

test("keeps the parameters the map does not know in their own group", () => {
	expect(names(unstagedParameters(hybrid))).toEqual(["added_by_backend"]);
});

test("reads a pipeline as columns joined by then, side-by-side stages by and", () => {
	expect(pipelineSummaryOf("hybrid_bm25")).toBe(
		"Vector search and BM25, then Rank fusion, then Answer",
	);
});

test("gives the first three architectures wide panels and the rest narrow ones", () => {
	expect([0, 1, 2, 3, 6].map(architecturePanelSpan)).toEqual([4, 4, 4, 3, 3]);
});
