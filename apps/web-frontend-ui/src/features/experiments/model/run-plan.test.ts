import { expect, test } from "vitest";

import { describeRunPlan, runCountOf } from "./run-plan";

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
