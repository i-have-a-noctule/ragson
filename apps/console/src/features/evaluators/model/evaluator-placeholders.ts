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
