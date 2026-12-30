/**
 * The count of paid model calls that the form shows before Start.
 *
 * Catches:
 * - a run that costs more calls than the form says
 * - a count of an agent that reads as exact when the agent can call the model more times
 */
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { describeModelCalls, modelCallEstimate } from "./run-plan";

const contender = fc.record({
	callsPerQuestion: fc.nat({ max: 50 }),
	isUpperBound: fc.boolean(),
});
const plan = fc.record({
	cases: fc.nat({ max: 3000 }),
	contenders: fc.array(contender, { maxLength: 12 }),
	scoringCalls: fc.nat({ max: 9 }),
});

test("one more question, contender or evaluator never lowers the count", async () => {
	await fc.assert(
		fc.property(
			plan,
			contender,
			({ cases, contenders, scoringCalls }, extra) => {
				const { total } = modelCallEstimate(cases, contenders, scoringCalls);

				expect(
					modelCallEstimate(cases + 1, contenders, scoringCalls).total,
				).toBeGreaterThanOrEqual(total);
				expect(
					modelCallEstimate(cases, [...contenders, extra], scoringCalls).total,
				).toBeGreaterThanOrEqual(total);
				expect(
					modelCallEstimate(cases, contenders, scoringCalls + 1).total,
				).toBeGreaterThanOrEqual(total);
			},
		),
	);
});

test("the count holds each answer and each score", () => {
	const estimate = modelCallEstimate(
		10,
		[
			{ callsPerQuestion: 1, isUpperBound: false },
			{ callsPerQuestion: 3, isUpperBound: false },
		],
		2,
	);

	expect(describeModelCalls(estimate)).toBe("About 80 model calls");
});

test("one agent makes the whole count a maximum", () => {
	const estimate = modelCallEstimate(
		1,
		[
			{ callsPerQuestion: 1, isUpperBound: false },
			{ callsPerQuestion: 8, isUpperBound: true },
		],
		0,
	);

	expect(describeModelCalls(estimate)).toBe("Up to 9 model calls");
});
