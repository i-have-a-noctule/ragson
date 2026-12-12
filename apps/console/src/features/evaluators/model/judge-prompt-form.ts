import { z } from "zod";
import {
	EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
} from "./evaluator-form";
import type { JudgePromptEntry, JudgePromptWrite } from "./evaluator-types";

const JUDGE_PROMPT_FIELDS: readonly (keyof JudgePromptWrite)[] = [
	"instructions",
	"pass_criterion",
	"fail_criterion",
];

const textWithin = (maximumLength: number, missing: string) =>
	z
		.string()
		.trim()
		.min(1, missing)
		.max(maximumLength, `Keep it under ${maximumLength} characters.`);

const judgePromptSchema = z.object({
	instructions: textWithin(
		EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
		"Write what the judge checks in the answer.",
	),
	pass_criterion: textWithin(
		EVALUATOR_CRITERION_MAXIMUM_LENGTH,
		"Say when the answer passes.",
	),
	fail_criterion: textWithin(
		EVALUATOR_CRITERION_MAXIMUM_LENGTH,
		"Say when the answer fails.",
	),
});

export type JudgePromptErrors = Partial<Record<keyof JudgePromptWrite, string>>;

export type JudgePromptRead =
	| { ok: true; write: JudgePromptWrite }
	| { ok: false; errors: JudgePromptErrors };

export function readJudgePromptForm(values: JudgePromptWrite): JudgePromptRead {
	const parsed = judgePromptSchema.safeParse(values);
	if (parsed.success) return { ok: true, write: parsed.data };
	const { fieldErrors } = z.flattenError(parsed.error);
	return {
		ok: false,
		errors: Object.fromEntries(
			JUDGE_PROMPT_FIELDS.flatMap((field) => {
				const message = fieldErrors[field]?.[0];
				return message ? [[field, message]] : [];
			}),
		),
	};
}

export const judgePromptValuesOf = ({
	instructions,
	pass_criterion,
	fail_criterion,
}: Pick<JudgePromptEntry, keyof JudgePromptWrite>): JudgePromptWrite => ({
	instructions,
	pass_criterion,
	fail_criterion,
});

export const isJudgePromptChanged = (
	initial: JudgePromptWrite,
	current: JudgePromptWrite,
): boolean =>
	JUDGE_PROMPT_FIELDS.some((field) => initial[field] !== current[field]);
