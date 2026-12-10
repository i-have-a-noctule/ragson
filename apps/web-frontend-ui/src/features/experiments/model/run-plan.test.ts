import { expect, test } from "vitest";

import {
	describeModelCalls,
	describeRunPlan,
	modelCallEstimate,
	runCountOf,
} from "./run-plan";

test("a run plan multiplies questions and contenders", () => {
	expect(runCountOf({ caseCount: 30, contenderCount: 7 })).toBe(210);
});

test("a run plan names each count in singular or plural", () => {
	expect(describeRunPlan({ caseCount: 0, contenderCount: 7 })).toBe(
		"0 questions × 7 contenders = 0 runs",
	);
	expect(describeRunPlan({ caseCount: 1, contenderCount: 1 })).toBe(
		"1 question × 1 contender = 1 run",
	);
});

test("a model call estimate adds every contender and one judge call per answer", () => {
	const estimate = modelCallEstimate(
		30,
		[
			{ callsPerQuestion: 1, isUpperBound: false },
			{ callsPerQuestion: 2, isUpperBound: false },
		],
		true,
	);
	expect(estimate).toEqual({ total: 30 + 60 + 60, isUpperBound: false });
	expect(describeModelCalls(estimate)).toBe("About 150 model calls");
});

test("an agentic contender makes the estimate an upper bound", () => {
	expect(
		describeModelCalls(
			modelCallEstimate(
				1,
				[{ callsPerQuestion: 6, isUpperBound: true }],
				false,
			),
		),
	).toBe("Up to 6 model calls");
});
