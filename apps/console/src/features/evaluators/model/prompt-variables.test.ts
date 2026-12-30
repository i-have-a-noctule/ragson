/**
 * The variables that the prompt editor shows as chips.
 *
 * Catches:
 * - a prompt that changes its text because the editor showed it
 * - a misspelled variable that looks like plain text, so the judge never gets its value
 * - an ordinary word that turns into a variable
 */
import { expect, test } from "vitest";
import {
	promptSegments,
	variableChoices,
	variableLabel,
	variablesIn,
} from "./prompt-variables";

const NAMES = ["question", "answer", "context", "expected_answer"];

const shownAs = (text: string) =>
	promptSegments(text, "judge", NAMES)
		.map((segment) =>
			segment.kind === "text" ? segment.text : `[${segment.name}]`,
		)
		.join("");

test("the judge rules show their bare names as variables, and plain words stay text", () => {
	expect(
		shownAs(
			"A fact in answer is wrong or contradicts expected_answer, answer declines although expected_answer gives an answer.",
		),
	).toBe(
		"A fact in [answer] is wrong or contradicts [expected_answer], [answer] declines although [expected_answer] gives an answer.",
	);
	expect(shownAs("answer responds to the question that was asked.")).toBe(
		"[answer] responds to the question that was asked.",
	);
});

test("the raw parts joined give the same prompt again", () => {
	const text = "Does `answer` say {{ x }}?\nanswer is short.";
	expect(
		promptSegments(text, "judge", NAMES)
			.map((segment) => (segment.kind === "text" ? segment.text : segment.raw))
			.join(""),
	).toBe(text);
});

test("double braces always promise a variable, backticks only for a known name", () => {
	expect(promptSegments("{{answr}}", "placeholder", NAMES)).toEqual([
		{ kind: "variable", name: "answr", raw: "{{answr}}", isKnown: false },
	]);
	expect(variablesIn("{{answr}} {{answer}}", "placeholder", NAMES)).toEqual([
		"answer",
	]);
	expect(promptSegments("`code`", "reference", NAMES)).toEqual([
		{ kind: "text", text: "`code`" },
	]);
});

test("one word names the passages in every prompt, and the main variables come first", () => {
	expect(variableLabel("context")).toBe(variableLabel("passages"));
	const choices = variableChoices(
		["category", "question", "answer"].map((name) => ({
			name,
			description: "",
		})),
	);
	expect(choices.main.map(({ name }) => name)).toEqual(["answer", "question"]);
	expect(choices.rare.map(({ name }) => name)).toEqual(["category"]);
});
