import { expect, test } from "vitest";

import {
	describeModelCalls,
	describeRunPlan,
	describeScoringCalls,
	enrichmentCallsPerQuestion,
	extraFactFilterCalls,
	modelCallEstimate,
	runCountOf,
	scoringCallsPerAnswer,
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
		scoringCallsPerAnswer(true, 0),
	);
	expect(estimate).toEqual({ total: 30 + 60 + 60, isUpperBound: false });
	expect(describeModelCalls(estimate)).toBe("About 150 model calls");
});

test("an agentic contender makes the estimate an upper bound", () => {
	expect(
		describeModelCalls(
			modelCallEstimate(1, [{ callsPerQuestion: 6, isUpperBound: true }], 0),
		),
	).toBe("Up to 6 model calls");
});

test("each evaluator adds one decision call per answer", () => {
	const estimate = modelCallEstimate(
		10,
		[
			{ callsPerQuestion: 0, isUpperBound: false },
			{ callsPerQuestion: 0, isUpperBound: false },
		],
		scoringCallsPerAnswer(true, 2),
	);
	expect(estimate.total).toBe(60);
	expect(describeScoringCalls(true, 2)).toBe(
		", one judge call and 2 calls of your metrics per answer included",
	);
	expect(describeScoringCalls(false, 1)).toBe(
		", 1 call of your metrics per answer included",
	);
	expect(describeScoringCalls(false, 0)).toBe("");
});

test("a search tool contender makes no enrichment calls", () => {
	expect(enrichmentCallsPerQuestion(2, false)).toBe(2);
	expect(enrichmentCallsPerQuestion(2, true)).toBe(0);
});

test("the fact filter pays once more for each extra search query", () => {
	expect(extraFactFilterCalls(true, 1)).toBe(0);
	expect(extraFactFilterCalls(true, 3)).toBe(2);
	expect(extraFactFilterCalls(false, 3)).toBe(0);
});
