import { expect, test } from "vitest";
import { isJudgePromptChanged, readJudgePromptForm } from "./judge-prompt-form";

const VALUES = {
	instructions: " Is it right? ",
	pass_criterion: "Right.",
	fail_criterion: "Wrong.",
};

test("a valid prompt is trimmed into the request body", () => {
	expect(readJudgePromptForm(VALUES)).toEqual({
		ok: true,
		write: { ...VALUES, instructions: "Is it right?" },
	});
});

test("each field names its own problem", () => {
	const read = readJudgePromptForm({
		instructions: "x".repeat(4001),
		pass_criterion: " ",
		fail_criterion: "Wrong.",
	});

	expect(read).toEqual({
		ok: false,
		errors: {
			instructions: "Keep the instruction under 4000 characters.",
			pass_criterion: "Say when the answer passes.",
		},
	});
});

test("a prompt is changed only when a value differs", () => {
	expect(isJudgePromptChanged(VALUES, { ...VALUES })).toBe(false);
	expect(
		isJudgePromptChanged(VALUES, { ...VALUES, fail_criterion: "No." }),
	).toBe(true);
});
