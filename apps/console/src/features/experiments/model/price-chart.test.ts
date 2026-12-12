import { expect, test } from "vitest";
import { niceStep, ticksOf } from "./price-chart";

test("a nice step is 1, 2 or 5 times a power of ten", () => {
	expect(niceStep(9, 5)).toBe(2);
	expect(niceStep(0.012, 5)).toBe(0.005);
	expect(niceStep(7000, 5)).toBe(2000);
	expect(niceStep(0, 5)).toBe(1);
});

test("the ticks are the multiples of the step inside the range", () => {
	expect(ticksOf(0.55, 0.92, 0.1)).toEqual([0.6, 0.7, 0.8, 0.9]);
	expect(ticksOf(0, 0.01, 0.005)).toEqual([0, 0.005, 0.01]);
});
