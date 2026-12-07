import { describe, expect, it } from "vitest";

import { passwordProblem, usernameProblem } from "./credential-rules";

describe("passwordProblem", () => {
	it("accepts 12 characters that match", () => {
		expect(passwordProblem("a".repeat(12), "a".repeat(12))).toBeNull();
	});

	it("refuses a short password", () => {
		expect(passwordProblem("a".repeat(11), "a".repeat(11))).toMatch(
			/at least 12/,
		);
	});

	it("counts the maximum in UTF-8 bytes", () => {
		const accented = "é".repeat(37);
		expect(passwordProblem(accented, accented)).toMatch(/at most 72 bytes/);
		expect(passwordProblem("a".repeat(72), "a".repeat(72))).toBeNull();
	});

	it("refuses a repeated password that differs", () => {
		expect(passwordProblem("a".repeat(12), "b".repeat(12))).toMatch(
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
