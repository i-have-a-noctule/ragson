import { expect, test } from "vitest";

import { effectiveBaseline, missingRunReasons } from "./run-readiness";

const ready = {
	name: "Policies",
	knowledgeBaseId: "policies",
	datasetId: "policies_cases",
	strategyCount: 2,
	indexCount: 1,
	missingModel: null,
};

test("a complete form has no reasons", () => {
	expect(missingRunReasons(ready)).toEqual([]);
});

test("each missing choice gives one reason in form order", () => {
	expect(
		missingRunReasons({
			...ready,
			name: " ",
			datasetId: null,
			strategyCount: 0,
			indexCount: 0,
			missingModel: "Pick a model for LLM or set it back to Default.",
		}),
	).toEqual([
		"Enter a name",
		"Choose a dataset with at least one case",
		"Choose at least one architecture",
		"Choose at least one ready index",
		"Pick a model for LLM or set it back to Default.",
	]);
});

test("without a knowledge base the dataset and index reasons stay hidden", () => {
	expect(
		missingRunReasons({
			...ready,
			knowledgeBaseId: null,
			datasetId: null,
			indexCount: 0,
		}),
	).toEqual(["Choose a knowledge base with an index"]);
});

test("the baseline is a chosen architecture, preferring Simple", () => {
	expect(effectiveBaseline(["hybrid", "simple"], null, "simple")).toBe(
		"simple",
	);
	expect(effectiveBaseline(["hybrid", "simple"], "hybrid", "simple")).toBe(
		"hybrid",
	);
	expect(effectiveBaseline(["hybrid"], "simple", "simple")).toBe("hybrid");
	expect(effectiveBaseline([], null, "simple")).toBeNull();
});
