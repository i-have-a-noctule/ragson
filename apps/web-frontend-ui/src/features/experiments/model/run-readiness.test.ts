import { expect, test } from "vitest";

import { missingRunReasons } from "./run-readiness";

const ready = {
	name: "Policies",
	knowledgeBaseId: "policies",
	datasetId: "policies_cases",
	contenderCount: 2,
	missingModel: null,
	contenderProblems: [],
	parallelRunsProblem: null,
};

test("a complete screen has no reasons", () => {
	expect(missingRunReasons(ready)).toEqual([]);
});

test("each missing choice gives one reason in screen order", () => {
	expect(
		missingRunReasons({
			...ready,
			name: " ",
			datasetId: null,
			contenderCount: 0,
			missingModel: "Pick a model for LLM or set it back to Default.",
			contenderProblems: ["Contender 2: Must be at least top k (5)."],
			parallelRunsProblem: "Parallel runs must be a whole number from 1 to 16.",
		}),
	).toEqual([
		"Enter a name",
		"Choose a dataset with at least one case",
		"Add a contender",
		"Pick a model for LLM or set it back to Default.",
		"Contender 2: Must be at least top k (5).",
		"Parallel runs must be a whole number from 1 to 16.",
	]);
});

test("without a knowledge base the dataset reason stays hidden", () => {
	expect(
		missingRunReasons({ ...ready, knowledgeBaseId: null, datasetId: null }),
	).toEqual(["Choose a knowledge base with an index"]);
});
