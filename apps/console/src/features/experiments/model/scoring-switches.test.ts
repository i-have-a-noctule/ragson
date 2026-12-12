import { expect, test } from "vitest";
import {
	decidingChecks,
	describeScoring,
	isScoringChanged,
	SCORE_EVERYTHING,
} from "./scoring-switches";

const NOTHING = {
	judge: false,
	context_similarity: false,
	hallucination_check: false,
};

test("only unsupported figures decide the winner when every switch is off", () => {
	expect(decidingChecks(NOTHING)).toEqual(["unsupported figures"]);
	expect(decidingChecks({ ...SCORE_EVERYTHING, judge: false })).toEqual([
		"unsupported figures",
		"context similarity",
		"hallucinations",
	]);
});

test("a switch that differs from the stored one is a change", () => {
	expect(isScoringChanged({ ...SCORE_EVERYTHING }, SCORE_EVERYTHING)).toBe(
		false,
	);
	expect(
		isScoringChanged({ ...SCORE_EVERYTHING, judge: false }, SCORE_EVERYTHING),
	).toBe(true);
});

test("the setup line names every switch with its state", () => {
	expect(describeScoring({ ...SCORE_EVERYTHING, judge: false })).toBe(
		"Judge off · Context similarity on · Hallucination check on",
	);
});
