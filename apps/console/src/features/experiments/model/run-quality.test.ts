import { expect, test } from "vitest";
import type { StrategyRun } from "./experiment-types";
import { isRightAnswer, qualityOf, scoringRuleOf } from "./run-quality";

const run = (
	status: StrategyRun["status"],
	correctness: number | null = null,
	passed = true,
): StrategyRun => ({
	contender_id: "a",
	strategy: "simple",
	index_id: "default",
	status,
	result: null,
	error: null,
	evaluation_error: null,
	evaluation:
		status === "done"
			? {
					passed,
					gates: [],
					flagged_spans: [],
					unsupported_figures: [],
					evaluation_errors: [],
					reference_metrics: { correctness_probability: correctness },
				}
			: null,
});

test("the quality of a run reads the judge, or the checks without a judge", () => {
	expect(qualityOf(run("failed"), "judge")).toBe(0);
	expect(qualityOf(run("done", 0.7), "judge")).toBe(0.7);
	expect(qualityOf(run("done", null), "judge")).toBeNull();
	expect(qualityOf(run("done", null, false), "gates")).toBe(0);
	expect(qualityOf(run("done", null, true), "gates")).toBe(1);
	expect(scoringRuleOf({ correctness_judge_configured: false })).toBe("gates");
	expect(scoringRuleOf({ correctness_judge_configured: true })).toBe("judge");
});

test("a failed run is a wrong answer, and a judged one needs half correctness", () => {
	expect(isRightAnswer(run("failed"))).toBe(false);
	expect(isRightAnswer(run("done", 0.9))).toBe(true);
	expect(isRightAnswer(run("done", 0.2))).toBe(false);
	expect(isRightAnswer(run("done", null, true))).toBe(true);
});
