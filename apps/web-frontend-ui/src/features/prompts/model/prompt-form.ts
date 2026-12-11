import { z } from "zod";
import type { PromptEntry, PromptWrite } from "./prompt-types";

// Mirrors PROMPT_NAME_MAXIMUM_LENGTH, PROMPT_DESCRIPTION_MAXIMUM_LENGTH and
// MAXIMUM_APPROACH_CHARACTERS on the server.
export const PROMPT_NAME_MAXIMUM_LENGTH = 120;
export const PROMPT_DESCRIPTION_MAXIMUM_LENGTH = 500;
export const APPROACH_MAXIMUM_CHARACTERS = 4000;

export const DIRECT_APPROACH_ID = "direct";
export const BUILT_IN_SOURCE = "built_in";

export interface PromptFormValues {
	name: string;
	description: string;
	text: string;
}

export const EMPTY_PROMPT_FORM: PromptFormValues = {
	name: "",
	description: "",
	text: "",
};

const promptFormSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Name the approach.")
		.max(
			PROMPT_NAME_MAXIMUM_LENGTH,
			`Keep the name under ${PROMPT_NAME_MAXIMUM_LENGTH} characters.`,
		),
	description: z
		.string()
		.trim()
		.max(
			PROMPT_DESCRIPTION_MAXIMUM_LENGTH,
			`Keep the description under ${PROMPT_DESCRIPTION_MAXIMUM_LENGTH} characters.`,
		),
	text: z
		.string()
		.trim()
		.min(1, "Write how the model works toward its answer.")
		.max(
			APPROACH_MAXIMUM_CHARACTERS,
			`Keep the approach under ${APPROACH_MAXIMUM_CHARACTERS} characters.`,
		),
});

export type PromptFormErrors = Partial<Record<keyof PromptFormValues, string>>;

export type PromptFormRead =
	| { ok: true; write: PromptWrite }
	| { ok: false; errors: PromptFormErrors };

export function readPromptForm(values: PromptFormValues): PromptFormRead {
	const parsed = promptFormSchema.safeParse(values);
	if (parsed.success) return { ok: true, write: parsed.data };
	const errors: PromptFormErrors = {};
	for (const issue of parsed.error.issues) {
		const field = issue.path[0];
		if (field === "name" || field === "description" || field === "text")
			errors[field] ??= issue.message;
	}
	return { ok: false, errors };
}

export const formValuesOf = (prompt: PromptEntry): PromptFormValues => ({
	name: prompt.name,
	description: prompt.description,
	text: prompt.text,
});

export const isFormChanged = (
	initial: PromptFormValues,
	current: PromptFormValues,
): boolean =>
	initial.name !== current.name ||
	initial.description !== current.description ||
	initial.text !== current.text;

/** The new and edit screens remember the screen that opened them, so Back, Cancel and Save return there. */
export const promptFormSearchSchema = z.object({
	from: z.enum(["details"]).optional().catch(undefined),
});

export type PromptFormSearch = z.infer<typeof promptFormSearchSchema>;

export type PromptFormReturn =
	| { screen: "details"; promptId: string }
	| { screen: "section" };

export function promptFormReturn(
	search: PromptFormSearch,
	promptId: string | null,
): PromptFormReturn {
	return search.from === "details" && promptId
		? { screen: "details", promptId }
		: { screen: "section" };
}

export const isSavedPrompt = (prompt: PromptEntry): boolean =>
	prompt.source !== BUILT_IN_SOURCE;
