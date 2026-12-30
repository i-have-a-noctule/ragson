import type {
	EvaluatorFormErrors,
	EvaluatorFormValues,
} from "./evaluator-form";
import type { MetricStage } from "./metric-stages";

export type MetricFormStep = "prompt" | "rules" | "test" | "name";

export const WRITTEN_METRIC_STEPS: readonly MetricFormStep[] = [
	"prompt",
	"rules",
	"test",
	"name",
];

/** The name of a judge metric is fixed. */
export const JUDGE_METRIC_STEPS: readonly MetricFormStep[] = [
	"prompt",
	"rules",
	"test",
];

export const METRIC_STEP_TITLES: Record<MetricFormStep, string> = {
	prompt: "Prompt",
	rules: "Pass or fail",
	test: "Test",
	name: "Name",
};

export const METRIC_STEP_SUMMARIES: Record<MetricFormStep, string> = {
	prompt: "What the AI checks",
	rules: "When an answer passes",
	test: "Try it on answers",
	name: "How it shows",
};

const STEP_FIELDS: Record<
	MetricFormStep,
	readonly (keyof EvaluatorFormValues)[]
> = {
	prompt: ["instruction"],
	rules: ["pass_criterion", "fail_criterion"],
	test: [],
	name: ["name", "description"],
};

const errorOfStep = (
	step: MetricFormStep,
	errors: EvaluatorFormErrors,
): string | undefined =>
	STEP_FIELDS[step].map((field) => errors[field]).find(Boolean);

export const stepWithError = (
	steps: readonly MetricFormStep[],
	errors: EvaluatorFormErrors,
): MetricFormStep | undefined =>
	steps.find((step) => errorOfStep(step, errors) !== undefined);

/** Why a step cannot open yet: the first thing that a step before it still needs. */
export function stepBlocker(
	steps: readonly MetricFormStep[],
	step: MetricFormStep,
	errors: EvaluatorFormErrors,
): string | null {
	const earlier = steps.slice(0, steps.indexOf(step));
	const unfinished = stepWithError(earlier, errors);
	return unfinished ? (errorOfStep(unfinished, errors) ?? null) : null;
}

export interface PromptStarter {
	stage: MetricStage;
	values: EvaluatorFormValues;
}

/** One example for each step of the pipeline that a prompt can check. */
export const PROMPT_STARTERS: readonly PromptStarter[] = [
	{
		stage: "answer",
		values: {
			name: "Gives a next step",
			description: "The answer tells the reader what to do next.",
			instruction:
				"Does {{answer}} tell the reader what to do next about {{question}}?",
			pass_criterion:
				"The answer names one clear action that the reader can take.",
			fail_criterion: "The answer gives facts, but no action.",
		},
	},
	{
		stage: "grounding",
		values: {
			name: "Keeps the limits",
			description: "The answer keeps the limits that the passages give.",
			instruction:
				"Does {{answer}} keep every limit and exception that {{passages}} give about {{question}}?",
			pass_criterion:
				"Each limit or exception in the passages is also in the answer, or the passages give none.",
			fail_criterion:
				"The answer leaves out a limit or an exception that changes what the reader can do.",
		},
	},
	{
		stage: "retrieval",
		values: {
			name: "Enough to answer",
			description: "The passages hold everything that the question needs.",
			instruction:
				"Do {{passages}} hold every fact needed to answer {{question}}?",
			pass_criterion:
				"A reader can answer the whole question from the passages alone.",
			fail_criterion: "A fact that the question needs is not in the passages.",
		},
	},
];
