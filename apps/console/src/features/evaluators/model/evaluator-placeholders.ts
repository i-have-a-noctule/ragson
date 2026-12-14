// Mirrors PLACEHOLDER_PATTERN in ragson_sdk/evaluation/evaluator_prompts.py.
const PLACEHOLDER_PATTERN = /\{\{\s*([a-z_]+)\s*\}\}/g;

export const placeholdersOf = (instruction: string): string[] => [
	...new Set(
		Array.from(instruction.matchAll(PLACEHOLDER_PATTERN), (match) => match[1]),
	),
];

export const unknownPlaceholders = (
	instruction: string,
	variableNames: readonly string[],
): string[] =>
	placeholdersOf(instruction).filter((name) => !variableNames.includes(name));

export const placeholderOf = (name: string) => `{{${name}}}`;

export interface PlaceholderInsertion {
	instruction: string;
	caret: number;
}

/** Inserts a placeholder at the caret, so a chip click keeps the text around it. */
export function withPlaceholderAt(
	instruction: string,
	caret: number,
	name: string,
): PlaceholderInsertion {
	const placeholder = placeholderOf(name);
	return {
		instruction:
			instruction.slice(0, caret) + placeholder + instruction.slice(caret),
		caret: caret + placeholder.length,
	};
}
