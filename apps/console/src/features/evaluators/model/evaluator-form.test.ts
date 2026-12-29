import { expect, test } from "vitest";
import {
	EVALUATOR_AGENT_PROMPT,
	EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	evaluatorFormReturn,
	isFormChanged,
	readEvaluatorForm,
} from "./evaluator-form";

const VARIABLES = ["question", "answer"];
const VALUES = {
	name: " Names the policy ",
	description: "",
	instruction: "Answer: {{answer}}",
	pass_criterion: "Names it.",
	fail_criterion: "Names none.",
};

test("a valid form is trimmed into the request body", () => {
	expect(readEvaluatorForm(VALUES, VARIABLES)).toEqual({
		ok: true,
		write: { ...VALUES, name: "Names the policy" },
	});
});

test("an unknown placeholder names the valid ones", () => {
	const read = readEvaluatorForm(
		{ ...VALUES, instruction: "{{questoin}}" },
		VARIABLES,
	);

	expect(read).toEqual({
		ok: false,
		errors: {
			instruction:
				"Unknown placeholders questoin. Use one of question, answer.",
		},
	});
});

test("blank and too long criteria name their fields", () => {
	const read = readEvaluatorForm(
		{
			...VALUES,
			pass_criterion: " ",
			fail_criterion: "x".repeat(EVALUATOR_CRITERION_MAXIMUM_LENGTH + 1),
		},
		VARIABLES,
	);

	expect(read).toEqual({
		ok: false,
		errors: {
			pass_criterion: "Say when the answer passes.",
			fail_criterion: `Keep the criterion under ${EVALUATOR_CRITERION_MAXIMUM_LENGTH} characters.`,
		},
	});
});

test("save returns to the screen that opened the form", () => {
	expect(evaluatorFormReturn({ from: "details" }, "evl_1")).toEqual({
		screen: "details",
		evaluatorId: "evl_1",
	});
	expect(evaluatorFormReturn({}, "evl_1")).toEqual({
		screen: "section",
		metric: "evl_1",
	});
	expect(evaluatorFormReturn({ copyOf: "concise" }, null)).toEqual({
		screen: "section",
		metric: "concise",
	});
});

test("a form is changed only when a value differs", () => {
	expect(isFormChanged(VALUES, { ...VALUES })).toBe(false);
	expect(isFormChanged(VALUES, { ...VALUES, fail_criterion: "x" })).toBe(true);
});

test("the coding agent asks every part of a new evaluator", () => {
	expect(EVALUATOR_AGENT_PROMPT).toContain("(its write-evaluator action)");
	expect(EVALUATOR_AGENT_PROMPT).toContain("- When an answer passes");
	expect(EVALUATOR_AGENT_PROMPT).not.toContain("already chose");
});
