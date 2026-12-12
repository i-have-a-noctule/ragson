import type { TextLanguage } from "./knowledge-base-types";

export interface TextLanguageOption {
	value: TextLanguage;
	label: string;
}

// One entry per TextLanguage of ragson_sdk/lexical/schemas.py, in the order the picker lists them.
export const TEXT_LANGUAGE_OPTIONS: readonly TextLanguageOption[] = [
	{ value: "english", label: "English" },
	{ value: "spanish", label: "Spanish" },
	{ value: "none", label: "Other (keep every word)" },
];

export const textLanguageOf = (candidate: string): TextLanguage | undefined =>
	TEXT_LANGUAGE_OPTIONS.find((option) => option.value === candidate)?.value;
