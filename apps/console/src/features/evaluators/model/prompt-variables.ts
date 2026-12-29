import { placeholderOf } from "./evaluator-placeholders";
import { TRIAL_SAMPLE_VALUES } from "./trial-samples";

/**
 * How a prompt text names a variable:
 * - `placeholder`: the prompt of a metric of the user, as {{answer}}.
 * - `reference`: its pass and fail rules, where the model reads the name of the value in backticks.
 * - `judge`: the texts of the judge, which use backticks and also the bare name.
 */
export type PromptSyntax = "placeholder" | "reference" | "judge";

export interface PromptVariable {
	name: string;
	description: string;
}

export type PromptSegment =
	| { kind: "text"; text: string }
	| { kind: "variable"; name: string; raw: string; isKnown: boolean };

// A bare name is a variable only where English needs no article, so "the question" stays plain text.
const PATTERNS: Record<PromptSyntax, RegExp> = {
	placeholder: /\{\{\s*([a-z_]+)\s*\}\}/g,
	reference: /`([a-z_]+)`/g,
	judge:
		/`([a-z_]+)`|\b(expected_answer)\b|(?<=^|[.,]\s|\b(?:of|in|by|or|and|although|that|contradicts)\s)(question|answer|context)\b/g,
};

export const variableToken = (name: string, syntax: PromptSyntax): string =>
	syntax === "placeholder" ? placeholderOf(name) : `\`${name}\``;

/** Cuts a prompt into plain text and variables; the raw texts joined give the prompt again. */
export function promptSegments(
	text: string,
	syntax: PromptSyntax,
	names: readonly string[],
): PromptSegment[] {
	const segments: PromptSegment[] = [];
	let end = 0;
	for (const match of text.matchAll(PATTERNS[syntax])) {
		const name = match[1] ?? match[2] ?? match[3];
		const isKnown = names.includes(name);
		// Backticks can hold any word; only double braces promise a variable.
		if (!isKnown && syntax !== "placeholder") continue;
		if (match.index > end)
			segments.push({ kind: "text", text: text.slice(end, match.index) });
		segments.push({ kind: "variable", name, raw: match[0], isKnown });
		end = match.index + match[0].length;
	}
	if (end < text.length) segments.push({ kind: "text", text: text.slice(end) });
	return segments;
}

export const variablesIn = (
	text: string,
	syntax: PromptSyntax,
	names: readonly string[],
): string[] => [
	...new Set(
		promptSegments(text, syntax, names).flatMap((segment) =>
			segment.kind === "variable" && segment.isKnown ? [segment.name] : [],
		),
	),
];

/** The judge calls the passages `context`; the user reads one word for them. */
const PASSAGES_OF_THE_JUDGE = "context";

const evaluatorNameOf = (name: string) =>
	name === PASSAGES_OF_THE_JUDGE ? "passages" : name;

export const variableLabel = (name: string): string =>
	evaluatorNameOf(name).replaceAll("_", " ");

export const variableExample = (name: string): string =>
	TRIAL_SAMPLE_VALUES[evaluatorNameOf(name)] ?? "";

/** A text of the judge in the syntax of a metric of the user, which is what a test can run. */
export const judgeTextAs = (
	text: string,
	syntax: PromptSyntax,
	names: readonly string[],
): string =>
	promptSegments(text, "judge", names)
		.map((segment) =>
			segment.kind === "text"
				? segment.text
				: variableToken(evaluatorNameOf(segment.name), syntax),
		)
		.join("");

const MAIN_VARIABLES = [
	"answer",
	"question",
	"passages",
	PASSAGES_OF_THE_JUDGE,
	"expected_answer",
];

export interface VariableChoices {
	main: PromptVariable[];
	rare: PromptVariable[];
}

/** The variables that most prompts need first; the rare ones wait behind More variables. */
export function variableChoices(
	variables: readonly PromptVariable[],
): VariableChoices {
	const rankOf = ({ name }: PromptVariable) => MAIN_VARIABLES.indexOf(name);
	return {
		main: variables
			.filter((variable) => rankOf(variable) >= 0)
			.sort((left, right) => rankOf(left) - rankOf(right)),
		rare: variables.filter((variable) => rankOf(variable) < 0),
	};
}
