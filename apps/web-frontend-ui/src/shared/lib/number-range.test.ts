import { expect, test } from "vitest";

import { clampToRange, percentAlong, steppedValue } from "./number-range";

const candidates = { minimum: 1, maximum: 100, step: 1 };
const decay = { minimum: 0.05, maximum: 1, step: 0.05 };

test("places a value along the range and clamps outside values", () => {
	expect(percentAlong(candidates, 1)).toBe(0);
	expect(percentAlong(candidates, 100)).toBe(100);
	expect(percentAlong(candidates, 500)).toBe(100);
	expect(percentAlong({ minimum: 5, maximum: 5, step: 1 }, 5)).toBe(0);
});

test("steps up and down without float noise", () => {
	expect(steppedValue(candidates, 20, 1)).toBe(21);
	expect(steppedValue(candidates, 20, -1)).toBe(19);
	expect(steppedValue(decay, 0.75, 1)).toBe(0.8);
	expect(steppedValue(decay, 0.5, -1)).toBe(0.45);
});

test("snaps an off-grid value before stepping and stops at the bounds", () => {
	expect(steppedValue(decay, 0.52, 1)).toBe(0.55);
	expect(steppedValue(candidates, 100, 1)).toBe(100);
	expect(steppedValue(candidates, 1, -1)).toBe(1);
	expect(clampToRange(candidates, -3)).toBe(1);
});
