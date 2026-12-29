import { expect, test } from "vitest";
import {
	isPass,
	isTrialReady,
	trialActionLabel,
	trialCallCount,
	trialMetricOf,
	trialMetricOfJudge,
} from "./evaluator-trial";

const VALUES = {
	name: " ",
	description: "",
	instruction: "Is every claim in `answer` supported by `context`?",
	pass_criterion: "Each claim of answer is stated by context.",
	fail_criterion: "The context does not say it.",
};

test("samples cost two calls and a real answer one", () => {
	expect(trialCallCount({ kind: "samples" })).toBe(2);
	expect(trialCallCount({ kind: "answer", answer: null })).toBe(1);
});

test("the action shows its calls, and a real answer waits for a pick", () => {
	expect(trialActionLabel({ kind: "samples" })).toBe("Run test: 2 AI calls");
	expect(isTrialReady({ kind: "answer", answer: null })).toBe(false);
});

test("an even chance passes", () => {
	expect([0.49, 0.5].map(isPass)).toEqual([false, true]);
});

test("a metric runs before it has a name", () => {
	expect(trialMetricOf(VALUES).name).toBe("Untitled metric");
});

test("a judge metric runs with the variables of a metric of the user", () => {
	expect(
		trialMetricOfJudge(VALUES, [
			"question",
			"answer",
			"context",
			"expected_answer",
		]),
	).toMatchObject({
		instruction: "Is every claim in {{answer}} supported by {{passages}}?",
		pass_criterion: "Each claim of `answer` is stated by `passages`.",
		fail_criterion: "The context does not say it.",
	});
});
