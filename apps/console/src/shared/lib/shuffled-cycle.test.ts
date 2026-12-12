import { expect, test } from "vitest";

import { type RandomSource, shuffledCycle } from "./shuffled-cycle";

const POOL = ["a", "b", "c", "d"] as const;

function seededRandom(seed: number): RandomSource {
	let state = seed;
	return () => {
		state = (state * 1103515245 + 12345) % 2147483648;
		return state / 2147483648;
	};
}

const draws = (next: () => string, count: number) =>
	Array.from({ length: count }, () => next());

test("covers every item before repeating one", () => {
	const firstRound = draws(shuffledCycle(POOL, seededRandom(3)), POOL.length);
	expect([...firstRound].sort()).toEqual([...POOL]);
});

test("never repeats an item back to back across rounds", () => {
	const sequence = draws(shuffledCycle(POOL, seededRandom(11)), 200);
	const hasImmediateRepeat = sequence.some(
		(item, index) => index > 0 && item === sequence[index - 1],
	);
	expect(hasImmediateRepeat).toBe(false);
});

test("is deterministic for the same random source", () => {
	const first = draws(shuffledCycle(POOL, seededRandom(5)), 12);
	const second = draws(shuffledCycle(POOL, seededRandom(5)), 12);
	expect(first).toEqual(second);
});

test("keeps returning the only item of a single-item pool", () => {
	expect(draws(shuffledCycle(["only"]), 3)).toEqual(["only", "only", "only"]);
});
