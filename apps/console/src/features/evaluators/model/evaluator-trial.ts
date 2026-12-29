import type { EvaluatorFormValues } from "./evaluator-form";
import type { EvaluatorTrialAnswer, EvaluatorWrite } from "./evaluator-types";
import { judgeTextAs } from "./prompt-variables";
import { TRIAL_SAMPLES } from "./trial-samples";

export type TrialTarget =
	{ kind: "samples" } | { kind: "answer"; answer: EvaluatorTrialAnswer | null };

export type TrialTargetKind = TrialTarget["kind"];

/** One AI call, of the decision model, per answer the trial scores. */
export const trialCallCount = (target: TrialTarget): number =>
	target.kind === "samples" ? TRIAL_SAMPLES.length : 1;

export const isTrialReady = (target: TrialTarget): boolean =>
	target.kind === "samples" || target.answer !== null;

export const trialCallText = (count: number): string =>
	count === 1 ? "1 AI call" : `${count} AI calls`;

export const trialActionLabel = (target: TrialTarget): string =>
	`Run test: ${trialCallText(trialCallCount(target))}`;

/** The score is the chance of a pass, so an answer passes from an even chance. */
const PASS_PROBABILITY = 0.5;

export const isPass = (score: number): boolean => score >= PASS_PROBABILITY;

const UNNAMED_METRIC = "Untitled metric";

/** The metric that a test runs. The user names it after the test, and the test never saves it. */
export const trialMetricOf = (values: EvaluatorFormValues): EvaluatorWrite => ({
	...values,
	name: values.name.trim() || UNNAMED_METRIC,
});

/** A judge metric as a metric of the user, because only those can run on their own. */
export const trialMetricOfJudge = (
	values: EvaluatorFormValues,
	variableNames: readonly string[],
): EvaluatorWrite => ({
	...values,
	instruction: judgeTextAs(values.instruction, "placeholder", variableNames),
	pass_criterion: judgeTextAs(
		values.pass_criterion,
		"reference",
		variableNames,
	),
	fail_criterion: judgeTextAs(
		values.fail_criterion,
		"reference",
		variableNames,
	),
});
