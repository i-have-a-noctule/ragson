import { expect, test } from "vitest";

import {
	type ExplainerStep,
	stepFillsAt,
	stepIndexAt,
	type Tween,
	tweenStateAt,
} from "./explainer-tweens";

const fade = (at: number, from: number, to: number): Tween<number> => ({
	at,
	duration: 100,
	from,
	to,
	easing: "linear",
});

test("holds the first tween's start value before any tween starts", () => {
	const state = tweenStateAt([fade(500, 0, 1)], 200);
	expect(state?.started).toBe(false);
	expect(state?.eased).toBe(0);
	expect(state?.tween.from).toBe(0);
});

test("hands the property to the latest tween that has started", () => {
	const tweens = [fade(0, 0, 1), fade(1000, 1, 0.3)];
	expect(tweenStateAt(tweens, 50)?.tween.to).toBe(1);
	expect(tweenStateAt(tweens, 50)?.progress).toBe(0.5);
	expect(tweenStateAt(tweens, 1050)?.tween.to).toBe(0.3);
	expect(tweenStateAt(tweens, 5000)?.progress).toBe(1);
});

test("treats a zero-length tween as finished once it starts", () => {
	const state = tweenStateAt([{ ...fade(300, 0, 1), duration: 0 }], 300);
	expect(state?.progress).toBe(1);
});

test("returns nothing for a property without tweens", () => {
	expect(tweenStateAt([], 10)).toBeUndefined();
});

const STEPS: ExplainerStep[] = [
	{ at: 0, title: "One", body: "" },
	{ at: 1000, title: "Two", body: "" },
	{ at: 3000, title: "Three", body: "" },
];

test("finds the step that owns a moment", () => {
	expect(stepIndexAt(STEPS, 0)).toBe(0);
	expect(stepIndexAt(STEPS, 999)).toBe(0);
	expect(stepIndexAt(STEPS, 1000)).toBe(1);
	expect(stepIndexAt(STEPS, 9999)).toBe(2);
});

test("fills finished steps and part of the current one", () => {
	expect(stepFillsAt(STEPS, 4000, 2000)).toEqual([1, 0.5, 0]);
	expect(stepFillsAt(STEPS, 4000, 4000)).toEqual([1, 1, 1]);
	expect(stepFillsAt(STEPS, 4000, 0)).toEqual([0, 0, 0]);
});
