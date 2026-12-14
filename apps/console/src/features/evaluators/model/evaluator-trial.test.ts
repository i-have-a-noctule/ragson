import { expect, test } from "vitest";
import {
	isTrialReady,
	trialActionLabel,
	trialCallCount,
} from "./evaluator-trial";

test("samples cost two calls and a real answer one", () => {
	expect(trialCallCount({ kind: "samples" })).toBe(2);
	expect(trialCallCount({ kind: "answer", answer: null })).toBe(1);
});

test("a real answer trial waits for a picked answer", () => {
	expect(isTrialReady({ kind: "answer", answer: null })).toBe(false);
	expect(trialActionLabel({ kind: "samples" })).toBe("Try on 2 sample answers");
});
