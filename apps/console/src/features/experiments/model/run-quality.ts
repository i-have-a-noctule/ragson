import type { Experiment, ScoringRule, StrategyRun } from "./experiment-types";

// Mirrors CORRECTNESS_THRESHOLD in ragson_sdk.evaluation.aggregation.
const CORRECTNESS_THRESHOLD = 0.5;

export const scoringRuleOf = (
	experiment: Pick<Experiment, "correctness_judge_configured">,
): ScoringRule => (experiment.correctness_judge_configured ? "judge" : "gates");

/** The quality of a finished run in [0, 1]; null when the judge gave it no score. */
export function qualityOf(run: StrategyRun, rule: ScoringRule): number | null {
	if (run.status === "failed") return 0;
	const evaluation = run.evaluation;
	if (run.status !== "done" || !evaluation) return null;
	if (rule === "gates") return evaluation.passed ? 1 : 0;
	return evaluation.reference_metrics?.correctness_probability ?? null;
}

/** Right means the judge found it correct; without a correctness judge, every check passed. */
export function isRightAnswer(run: StrategyRun): boolean {
	const evaluation = run.evaluation;
	if (run.status !== "done" || !evaluation) return false;
	const correctness =
		evaluation.reference_metrics?.correctness_probability ?? null;
	return correctness === null
		? evaluation.passed
		: correctness >= CORRECTNESS_THRESHOLD;
}
