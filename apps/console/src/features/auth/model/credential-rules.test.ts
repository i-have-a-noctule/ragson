import { describe, expect, it } from "vitest";

import { passwordProblem, usernameProblem } from "./credential-rules";

describe("passwordProblem", () => {
	it("accepts 8 characters that match", () => {
		expect(passwordProblem("a".repeat(8), "a".repeat(8))).toBeNull();
	});

	it("refuses a short password", () => {
		expect(passwordProblem("a".repeat(7), "a".repeat(7))).toMatch(/at least 8/);
	});

	it("counts the maximum in UTF-8 bytes", () => {
		const accented = "é".repeat(37);
		expect(passwordProblem(accented, accented)).toMatch(/at most 72 bytes/);
		expect(passwordProblem("a".repeat(72), "a".repeat(72))).toBeNull();
	});

	it("refuses a repeated password that differs", () => {
		expect(passwordProblem("a".repeat(8), "b".repeat(8))).toMatch(
			/do not match/,
		);
	});
});

describe("usernameProblem", () => {
	it("accepts the allowed characters", () => {
		expect(usernameProblem("bryan.duarte-1")).toBeNull();
	});

	it("refuses spaces and short names", () => {
		expect(usernameProblem("no spaces")).not.toBeNull();
		expect(usernameProblem("ab")).not.toBeNull();
	});
});
