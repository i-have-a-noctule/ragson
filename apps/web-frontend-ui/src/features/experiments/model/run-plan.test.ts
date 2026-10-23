import { expect, test } from "vitest";

import { describeRunPlan, runCountOf } from "./run-plan";

test("a run plan multiplies questions, architectures and indexes", () => {
	expect(runCountOf({ caseCount: 30, strategyCount: 7, indexCount: 2 })).toBe(
		420,
	);
});

test("a run plan names each count in singular or plural", () => {
	expect(
		describeRunPlan({ caseCount: 0, strategyCount: 7, indexCount: 1 }),
	).toBe("0 questions × 7 architectures × 1 index = 0 runs");
	expect(
		describeRunPlan({ caseCount: 1, strategyCount: 1, indexCount: 2 }),
	).toBe("1 question × 1 architecture × 2 indexes = 2 runs");
});
