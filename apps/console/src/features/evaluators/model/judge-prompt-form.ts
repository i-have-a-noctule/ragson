import { z } from "zod";
import {
	criterion,
	EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
	type EvaluatorFormErrors,
	type EvaluatorFormValues,
} from "./evaluator-form";
import type { JudgePromptEntry, JudgePromptWrite } from "./evaluator-types";

const judgePromptSchema = z.object({
	instruction: z
		.string()
		.trim()
		.min(1, "Write what the AI checks.")
		.max(
			EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
			`Keep the prompt under ${EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH} characters.`,
		),
	pass_criterion: criterion("Say when the answer passes."),
	fail_criterion: criterion("Say when the answer fails."),
});

/** A judge metric in the form that every metric shares. Its name is fixed and it has no description. */
export const judgeFormValuesOf = (
	prompt: Pick<JudgePromptEntry, keyof JudgePromptWrite>,
	name: string,
): EvaluatorFormValues => ({
	name,
	description: "",
	instruction: prompt.instructions,
	pass_criterion: prompt.pass_criterion,
	fail_criterion: prompt.fail_criterion,
});

export function judgeFormErrorsOf(
	values: EvaluatorFormValues,
): EvaluatorFormErrors {
	const parsed = judgePromptSchema.safeParse(values);
	if (parsed.success) return {};
	const { fieldErrors } = z.flattenError(parsed.error);
	return {
		instruction: fieldErrors.instruction?.[0],
		pass_criterion: fieldErrors.pass_criterion?.[0],
		fail_criterion: fieldErrors.fail_criterion?.[0],
	};
}

export const judgePromptWriteOf = (
	values: EvaluatorFormValues,
): JudgePromptWrite => ({
	instructions: values.instruction.trim(),
	pass_criterion: values.pass_criterion.trim(),
	fail_criterion: values.fail_criterion.trim(),
});
