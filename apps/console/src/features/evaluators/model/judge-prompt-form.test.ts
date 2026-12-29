import { expect, test } from "vitest";
import {
	judgeFormErrorsOf,
	judgeFormValuesOf,
	judgePromptWriteOf,
} from "./judge-prompt-form";

const PROMPT = {
	instructions: " Is it right? ",
	pass_criterion: "Right.",
	fail_criterion: "Wrong.",
};

test("a judge prompt goes through the form and comes back trimmed", () => {
	const values = judgeFormValuesOf(PROMPT, "Correct");

	expect(judgeFormErrorsOf(values)).toEqual({});
	expect(judgePromptWriteOf(values)).toEqual({
		...PROMPT,
		instructions: "Is it right?",
	});
});

test("each field names its own problem", () => {
	expect(
		judgeFormErrorsOf({
			...judgeFormValuesOf(PROMPT, "Correct"),
			instruction: "x".repeat(4001),
			pass_criterion: " ",
		}),
	).toEqual({
		instruction: "Keep the prompt under 4000 characters.",
		pass_criterion: "Say when the answer passes.",
	});
});
