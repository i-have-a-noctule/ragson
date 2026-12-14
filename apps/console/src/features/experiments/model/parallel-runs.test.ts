import { expect, test } from "vitest";

import {
	parallelRunsOverride,
	parallelRunsRange,
	readParallelRuns,
} from "./parallel-runs";

const defaults = {
	max_concurrent_runs: 8,
	maximum_concurrent_runs: 16,
	provider_max_attempts: 3,
	maximum_provider_max_attempts: 10,
};

test("the server default sends no override", () => {
	expect(parallelRunsOverride(8, defaults)).toBeNull();
});

test("any other value is sent as the override", () => {
	expect(parallelRunsOverride(1, defaults)).toBe(1);
	expect(parallelRunsOverride(16, defaults)).toBe(16);
});

test("a whole number inside the bounds reads as its value", () => {
	expect(readParallelRuns("12", defaults)).toEqual({ ok: true, value: 12 });
});

test.each(["", "0", "17", "2.5", "many", "1e1", "0x8"])(
	"%j is refused with the bounds",
	(text) => {
		expect(readParallelRuns(text, defaults)).toEqual({
			ok: false,
			message: "Parallel runs must be a whole number from 1 to 16.",
		});
	},
);

test("the range runs from one to the server maximum", () => {
	expect(parallelRunsRange(defaults)).toEqual({
		minimum: 1,
		maximum: 16,
		step: 1,
	});
});
