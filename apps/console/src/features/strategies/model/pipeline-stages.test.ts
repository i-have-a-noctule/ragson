import { expect, test } from "vitest";

import {
	columnParameters,
	pipelineFlowOf,
	pipelineSummaryOf,
	unstagedParameters,
	visibleParameters,
} from "./pipeline-stages";
import type {
	ParameterSpec,
	PipelineStage,
	StrategyParameterCatalog,
} from "./strategy-types";

const stage = (
	label: string,
	parameterNames: string[],
	kind: PipelineStage["kind"] = "retrieval",
): PipelineStage => ({
	id: label,
	label,
	kind,
	model_call: null,
	parameter_names: parameterNames,
});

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
	options: [],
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
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	pipeline: [
		[
			stage("Vector search", ["retriever_candidate_count"]),
			stage("BM25", ["retriever_candidate_count", "bm25_length_normalization"]),
		],
		[stage("Rank fusion", [], "fusion")],
		[stage("Answer", ["top_k"], "model")],
	],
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
	expect(pipelineSummaryOf(hybrid)).toBe(
		"Vector search and BM25, then Rank fusion, then Answer",
	);
	expect(pipelineFlowOf(hybrid)).toBe(
		"Vector search + BM25 → Rank fusion → Answer",
	);
});

test("a setting with a condition shows only while its owner has the expected value", () => {
	const contextDelivery: ParameterSpec = {
		...spec("context_delivery"),
		type: "choice",
		default: "inject",
	};
	const maxSearches: ParameterSpec = {
		...spec("max_searches"),
		shown_when: { parameter: "context_delivery", equals: "search_tool" },
	};
	const specs = [contextDelivery, maxSearches, spec("top_k")];
	const namesOf = (shown: readonly ParameterSpec[]) =>
		shown.map((shownSpec) => shownSpec.name);

	expect(namesOf(visibleParameters(specs, {}))).toEqual([
		"context_delivery",
		"top_k",
	]);
	expect(
		namesOf(visibleParameters(specs, { context_delivery: "search_tool" })),
	).toEqual(["context_delivery", "max_searches", "top_k"]);
});
