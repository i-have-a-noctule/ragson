import { expect, test } from "vitest";
import {
	EVALUATOR_AGENT_PROMPT,
	EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	formOriginOf,
	isFormChanged,
	readEvaluatorForm,
	variablesSent,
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
			instruction: "Unknown variables questoin. Use one of question, answer.",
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

test("a rule can name only a variable that the prompt sends", () => {
	const read = readEvaluatorForm(
		{ ...VALUES, pass_criterion: "`answer` replies to `question`." },
		VARIABLES,
	);

	expect(read).toEqual({
		ok: false,
		errors: {
			pass_criterion:
				"The prompt does not use question. Add it to the prompt, or remove it here.",
		},
	});
	expect(variablesSent("Is it polite?")).toEqual(["answer"]);
});

test("Back returns to the details only when they opened the form", () => {
	expect(formOriginOf({ from: "details" }, "evl_1")).toBe("evl_1");
	expect(formOriginOf({ from: "details", copyOf: "concise" }, null)).toBe(
		"concise",
	);
	expect(formOriginOf({ copyOf: "concise" }, null)).toBeNull();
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
