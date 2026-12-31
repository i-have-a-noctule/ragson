import { describe, expect, it } from "vitest";
import type { Experiment, StrategyRun } from "./experiment-types";
import { missingAnswersOf } from "./missing-answers";

/**
 * Catches:
 * - a Resume button that promises to run failed runs, which the server never runs again
 * - an answer without a score that the button leaves out of its count
 */

const run = (facts: Partial<StrategyRun>): StrategyRun => ({
	contender_id: "a",
	strategy: "simple",
	index_id: "default",
	status: "done",
	...facts,
});

const experimentOf = (runs: StrategyRun[]): Pick<Experiment, "cases"> => ({
	cases: [
		{
			case: {
				case_id: "1",
				question: "Q",
				expected_answer: "A",
				expected_source_paths: [],
			},
			runs,
		},
	],
});

describe("missingAnswersOf", () => {
	it("counts the runs that did not run and the answers without a score", () => {
		const experiment = experimentOf([
			run({ status: "cancelled" }),
			run({ status: "done" }),
			run({ status: "done", evaluation_error: "the judge failed" }),
			run({ status: "failed", error: "timeout" }),
		]);

		expect(missingAnswersOf(experiment)).toBe(2);
	});
});
