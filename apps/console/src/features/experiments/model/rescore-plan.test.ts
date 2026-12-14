import { expect, test } from "vitest";
import {
	choicesOfStored,
	describeRescoreCalls,
	hasNothingToRescore,
	rescoreBodyOf,
} from "./rescore-plan";
import { SCORE_EVERYTHING } from "./scoring-switches";

const CONCISE = { source: "built_in" as const, evaluator_id: "concise" };
const POLICY = { source: "saved" as const, evaluator_id: "evl_1" };

const choice = (
	evaluators: (typeof CONCISE | typeof POLICY)[],
	scoring = SCORE_EVERYTHING,
) => ({ evaluators, scoring });

test("the body holds only what changed", () => {
	const judgeOff = { ...SCORE_EVERYTHING, judge: false };
	expect(
		rescoreBodyOf(choice([POLICY, CONCISE]), choice([CONCISE, POLICY])),
	).toEqual({});
	expect(rescoreBodyOf(choice([CONCISE]), choice([CONCISE, POLICY]))).toEqual({
		evaluators: [CONCISE],
	});
	expect(rescoreBodyOf(choice([]), choice([CONCISE]))).toEqual({
		evaluators: [],
	});
	expect(rescoreBodyOf(choice([CONCISE], judgeOff), choice([CONCISE]))).toEqual(
		{ scoring: judgeOff },
	);
});

test("a stored copy becomes its choice", () => {
	const storedConcise = { ...CONCISE, name: "Concise", version: "x" };
	expect(choicesOfStored([storedConcise])).toEqual([CONCISE]);
});

test("the call count multiplies answers and calls per answer", () => {
	expect(describeRescoreCalls(60, 3)).toBe(
		"60 answers × 3 calls = 180 decision calls",
	);
	expect(describeRescoreCalls(1, 1)).toBe(
		"1 answer × 1 call = 1 decision call",
	);
});

test("a change that leaves nothing to pay is still a re-score to run", () => {
	const judgeOff = { ...SCORE_EVERYTHING, judge: false };
	expect(
		hasNothingToRescore(0, choice([], judgeOff), choice([], judgeOff)),
	).toBe(true);
	expect(
		hasNothingToRescore(0, choice([], judgeOff), choice([CONCISE], judgeOff)),
	).toBe(false);
	expect(hasNothingToRescore(0, choice([], judgeOff), choice([]))).toBe(false);
	expect(hasNothingToRescore(1, choice([]), choice([]))).toBe(false);
});
