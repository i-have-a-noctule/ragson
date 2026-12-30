import { z } from "zod";
import { codingAgentPrompt } from "@/features/mcp";
import { placeholdersOf, unknownPlaceholders } from "./evaluator-placeholders";
import type { EvaluatorEntry, EvaluatorWrite } from "./evaluator-types";
import { variableLabel, variablesIn } from "./prompt-variables";

// Mirrors the EVALUATOR_*_MAXIMUM_LENGTH constants in ragson_server/application/evaluators/schemas.py.
export const EVALUATOR_NAME_MAXIMUM_LENGTH = 120;
export const EVALUATOR_DESCRIPTION_MAXIMUM_LENGTH = 500;
export const EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH = 4000;
export const EVALUATOR_CRITERION_MAXIMUM_LENGTH = 500;

export const BUILT_IN_EVALUATOR_SOURCE = "built_in";

export const EVALUATOR_SOURCE_LABELS: Record<EvaluatorEntry["source"], string> =
	{
		built_in: "Ready-made",
		saved: "Written by you",
	};

export interface EvaluatorFormValues {
	name: string;
	description: string;
	instruction: string;
	pass_criterion: string;
	fail_criterion: string;
}

const FORM_FIELDS: readonly (keyof EvaluatorFormValues)[] = [
	"name",
	"description",
	"instruction",
	"pass_criterion",
	"fail_criterion",
];

export const EMPTY_EVALUATOR_FORM: EvaluatorFormValues = {
	name: "",
	description: "",
	instruction: "",
	pass_criterion: "",
	fail_criterion: "",
};

export const criterion = (missing: string) =>
	z
		.string()
		.trim()
		.min(1, missing)
		.max(
			EVALUATOR_CRITERION_MAXIMUM_LENGTH,
			`Keep the criterion under ${EVALUATOR_CRITERION_MAXIMUM_LENGTH} characters.`,
		);

const evaluatorFormSchema = (variableNames: readonly string[]) =>
	z.object({
		name: z
			.string()
			.trim()
			.min(1, "Name the metric.")
			.max(
				EVALUATOR_NAME_MAXIMUM_LENGTH,
				`Keep the name under ${EVALUATOR_NAME_MAXIMUM_LENGTH} characters.`,
			),
		description: z
			.string()
			.trim()
			.max(
				EVALUATOR_DESCRIPTION_MAXIMUM_LENGTH,
				`Keep the description under ${EVALUATOR_DESCRIPTION_MAXIMUM_LENGTH} characters.`,
			),
		instruction: z
			.string()
			.trim()
			.min(1, "Write what the AI checks.")
			.max(
				EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
				`Keep the prompt under ${EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH} characters.`,
			)
			.superRefine((instruction, context) => {
				const unknown = unknownPlaceholders(instruction, variableNames);
				if (unknown.length === 0) return;
				context.addIssue({
					code: "custom",
					message: `Unknown variables ${unknown.join(", ")}. Use one of ${variableNames.join(", ")}.`,
				});
			}),
		pass_criterion: criterion("Say when the answer passes."),
		fail_criterion: criterion("Say when the answer fails."),
	});

export type EvaluatorFormErrors = Partial<
	Record<keyof EvaluatorFormValues, string>
>;

/** The model gets only the values that the prompt names; without any, it gets the answer. */
export const variablesSent = (instruction: string): string[] => {
	const names = placeholdersOf(instruction);
	return names.length > 0 ? names : ["answer"];
};

/** A rule that names a variable the prompt never sends asks about a text that the model does not have. */
function unsentVariableErrors(
	values: EvaluatorFormValues,
	variableNames: readonly string[],
): EvaluatorFormErrors {
	const sent = variablesSent(values.instruction);
	const errors: EvaluatorFormErrors = {};
	for (const field of ["pass_criterion", "fail_criterion"] as const) {
		const unsent = variablesIn(
			values[field],
			"reference",
			variableNames,
		).filter((name) => !sent.includes(name));
		if (unsent.length > 0)
			errors[field] =
				`The prompt does not use ${unsent.map(variableLabel).join(", ")}. Add it to the prompt, or remove it here.`;
	}
	return errors;
}

export type EvaluatorFormRead =
	| { ok: true; write: EvaluatorWrite }
	| { ok: false; errors: EvaluatorFormErrors };

const isFormField = (field: unknown): field is keyof EvaluatorFormValues =>
	FORM_FIELDS.some((name) => name === field);

export function readEvaluatorForm(
	values: EvaluatorFormValues,
	variableNames: readonly string[],
): EvaluatorFormRead {
	const parsed = evaluatorFormSchema(variableNames).safeParse(values);
	const errors = unsentVariableErrors(values, variableNames);
	if (parsed.success)
		return Object.keys(errors).length === 0
			? { ok: true, write: parsed.data }
			: { ok: false, errors };
	for (const issue of parsed.error.issues) {
		const field = issue.path[0];
		if (isFormField(field)) errors[field] ??= issue.message;
	}
	return { ok: false, errors };
}

export const formValuesOf = (
	evaluator: EvaluatorEntry,
): EvaluatorFormValues => ({
	name: evaluator.name,
	description: evaluator.description,
	instruction: evaluator.instruction,
	pass_criterion: evaluator.pass_criterion,
	fail_criterion: evaluator.fail_criterion,
});

/** A new form filled with the text of another evaluator. */
export const copyValuesOf = (
	evaluator: EvaluatorEntry,
): EvaluatorFormValues => ({
	...formValuesOf(evaluator),
	name: `${evaluator.name} copy`,
});

export const isFormChanged = (
	initial: EvaluatorFormValues,
	current: EvaluatorFormValues,
): boolean => FORM_FIELDS.some((field) => initial[field] !== current[field]);

/** The new and edit screens remember the screen that opened them, so Back and Cancel return there. */
export const evaluatorFormSearchSchema = z.object({
	from: z.enum(["details"]).optional().catch(undefined),
	/** The evaluator whose text fills a new form. */
	copyOf: z.string().min(1).optional().catch(undefined),
});

export type EvaluatorFormSearch = z.infer<typeof evaluatorFormSearchSchema>;

/** The metric whose details opened the form, or null when the Evals table did. */
export const formOriginOf = (
	search: EvaluatorFormSearch,
	metricId: string | null,
): string | null =>
	search.from === "details" ? (metricId ?? search.copyOf ?? null) : null;

export const isSavedEvaluator = (evaluator: EvaluatorEntry): boolean =>
	evaluator.source !== BUILT_IN_EVALUATOR_SOURCE;

/** The description, or the pass criterion of an evaluator saved without one. */
export const evaluatorSummaryOf = (evaluator: EvaluatorEntry): string =>
	evaluator.description || evaluator.pass_criterion;

export const EVALUATOR_AGENT_PROMPT = codingAgentPrompt({
	action: "write-evaluator",
	facts: [],
	openDecisions: [
		"What the metric checks in every answer",
		"When an answer passes",
		"When an answer fails",
		"The metric name",
	],
});
