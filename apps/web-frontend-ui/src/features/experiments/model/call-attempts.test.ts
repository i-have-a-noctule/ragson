import { expect, test } from "vitest";

import {
	callAttemptsOverride,
	callAttemptsRange,
	readCallAttempts,
} from "./call-attempts";

const defaults = {
	max_concurrent_runs: 8,
	maximum_concurrent_runs: 16,
	provider_max_attempts: 3,
	maximum_provider_max_attempts: 10,
};

test("the default of the Models screen sends no override", () => {
	expect(callAttemptsOverride(3, defaults)).toBeNull();
});

test("any other value is sent as the override, one included", () => {
	expect(callAttemptsOverride(1, defaults)).toBe(1);
	expect(callAttemptsOverride(10, defaults)).toBe(10);
});

test("a whole number inside the bounds reads as its value", () => {
	expect(readCallAttempts(" 5 ", defaults)).toEqual({ ok: true, value: 5 });
});

test.each(["", "0", "11", "2.5", "many"])(
	"%j is refused with the bounds",
	(text) => {
		expect(readCallAttempts(text, defaults)).toEqual({
			ok: false,
			message: "Attempts per model call must be a whole number from 1 to 10.",
		});
	},
);

test("the range runs from one attempt to the server maximum", () => {
	expect(callAttemptsRange(defaults)).toEqual({
		minimum: 1,
		maximum: 10,
		step: 1,
	});
});
