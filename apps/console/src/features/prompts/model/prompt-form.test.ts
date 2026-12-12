import { expect, test } from "vitest";
import {
	APPROACH_MAXIMUM_CHARACTERS,
	isFormChanged,
	readPromptForm,
} from "./prompt-form";

test("a valid form is trimmed into the request body", () => {
	expect(
		readPromptForm({
			name: "  Legal tone ",
			description: "",
			text: " Answer like a contract clerk. ",
		}),
	).toEqual({
		ok: true,
		write: {
			name: "Legal tone",
			description: "",
			text: "Answer like a contract clerk.",
		},
	});
});

test("a blank name and a too long approach name their fields", () => {
	const read = readPromptForm({
		name: "   ",
		description: "",
		text: "x".repeat(APPROACH_MAXIMUM_CHARACTERS + 1),
	});

	expect(read).toEqual({
		ok: false,
		errors: {
			name: "Name the approach.",
			text: `Keep the approach under ${APPROACH_MAXIMUM_CHARACTERS} characters.`,
		},
	});
});

test("a form is changed only when a value differs", () => {
	const values = { name: "a", description: "", text: "b" };
	expect(isFormChanged(values, { ...values })).toBe(false);
	expect(isFormChanged(values, { ...values, text: "c" })).toBe(true);
});
