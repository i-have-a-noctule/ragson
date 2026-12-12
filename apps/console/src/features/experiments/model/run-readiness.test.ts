import { expect, test } from "vitest";

import { missingRunReasons, missingSetupReasons } from "./run-readiness";

const ready = {
	name: "Policies",
	knowledgeBaseId: "policies",
	testsetId: "policies_cases",
	contenderCount: 2,
	missingModel: null,
	contenderProblems: [],
	parallelRunsProblem: null,
	callAttemptsProblem: null,
};

test("a complete screen has no reasons", () => {
	expect(missingRunReasons(ready)).toEqual([]);
});

test("each missing choice gives one reason in screen order", () => {
	expect(
		missingRunReasons({
			...ready,
			name: " ",
			testsetId: null,
			contenderCount: 0,
			missingModel: "Pick a model for LLM or set it back to Default.",
			contenderProblems: ["Contender 2: Must be at least top k (5)."],
			parallelRunsProblem: "Parallel runs must be a whole number from 1 to 16.",
		}),
	).toEqual([
		"Enter a name",
		"Choose a test set with at least one case",
		"Parallel runs must be a whole number from 1 to 16.",
		"Add a contender",
		"Pick a model for LLM or set it back to Default.",
		"Contender 2: Must be at least top k (5).",
	]);
});

test("without a knowledge base the testset reason stays hidden", () => {
	expect(
		missingRunReasons({ ...ready, knowledgeBaseId: null, testsetId: null }),
	).toEqual(["Choose a knowledge base with an index"]);
});

test("the setup step waits only for its own fields, not for the contenders", () => {
	const withoutContenders = {
		...ready,
		contenderCount: 0,
		contenderProblems: ["Contender 2: Must be at least top k (5)."],
	};
	expect(missingSetupReasons(withoutContenders)).toEqual([]);
	expect(
		missingSetupReasons({
			...ready,
			name: "",
			parallelRunsProblem: "Parallel runs must be a whole number from 1 to 16.",
		}),
	).toEqual([
		"Enter a name",
		"Parallel runs must be a whole number from 1 to 16.",
	]);
});
