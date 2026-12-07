import { expect, test } from "vitest";

import { editedToken, maskedToken } from "./setup-token-mask";

const TOKEN = "100e2769f1db4cb67052e386815aa479";

test("shows only the first and last four characters", () => {
	expect(maskedToken(TOKEN)).toBe(`100e${"•".repeat(24)}a479`);
	expect(maskedToken("abcdefgh")).toBe("••••••••");
	expect(maskedToken("")).toBe("");
});

test("a paste into the empty field keeps the whole token", () => {
	expect(editedToken("", TOKEN, TOKEN.length)).toEqual({
		token: TOKEN,
		caret: TOKEN.length,
	});
});

test("typing at the end and deleting a hidden character edit the real token", () => {
	const typed = editedToken("abcdefghij", `${maskedToken("abcdefghij")}k`, 11);
	expect(typed.token).toBe("abcdefghijk");
	const display = maskedToken("abcdefghijkl");
	// Backspace on the hidden "f" at index 5 leaves the caret at 5.
	const deleted = editedToken(
		"abcdefghijkl",
		display.slice(0, 5) + display.slice(6),
		5,
	);
	expect(deleted.token).toBe("abcdeghijkl");
});

test("a paste over a selection replaces only the selected characters", () => {
	const display = maskedToken("abcdefghijkl");
	const replaced = editedToken(
		"abcdefghijkl",
		`${display.slice(0, 2)}XY${display.slice(10)}`,
		4,
	);
	expect(replaced.token).toBe("abXYkl");
});

test("clearing the field clears the token", () => {
	expect(editedToken(TOKEN, "", 0).token).toBe("");
});
