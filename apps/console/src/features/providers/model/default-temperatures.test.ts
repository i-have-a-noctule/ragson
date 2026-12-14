import { expect, test } from "vitest";

import { readTemperature } from "./default-temperatures";

test("a decimal inside 0 to 2 reads as a temperature", () => {
	expect(readTemperature(" 0.25 ", "Answer temperature")).toEqual({
		ok: true,
		value: 0.25,
	});
	expect(readTemperature("0", "Answer temperature")).toEqual({
		ok: true,
		value: 0,
	});
	expect(readTemperature("2", "Answer temperature")).toEqual({
		ok: true,
		value: 2,
	});
});

test("text, negative or too large values say the allowed range", () => {
	const refusal = {
		ok: false,
		message: "Answer temperature must be a number from 0 to 2.",
	};
	expect(readTemperature("warm", "Answer temperature")).toEqual(refusal);
	expect(readTemperature("-0.1", "Answer temperature")).toEqual(refusal);
	expect(readTemperature("2.5", "Answer temperature")).toEqual(refusal);
	expect(readTemperature("", "Answer temperature")).toEqual(refusal);
});
