import { expect, test } from "vitest";
import {
	choicesOfStored,
	describeRescoreCalls,
	rescoreEvaluatorsOf,
} from "./rescore-plan";

const CONCISE = { source: "built_in" as const, evaluator_id: "concise" };
const POLICY = { source: "saved" as const, evaluator_id: "evl_1" };

test("an unchanged set sends no evaluators, a changed one sends them all", () => {
	expect(rescoreEvaluatorsOf([POLICY, CONCISE], [CONCISE, POLICY])).toBeNull();
	expect(rescoreEvaluatorsOf([CONCISE], [CONCISE, POLICY])).toEqual([CONCISE]);
	expect(rescoreEvaluatorsOf([], [CONCISE])).toEqual([]);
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
