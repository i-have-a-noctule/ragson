import type { StoredEvaluator } from "@/features/evaluators";
import { ScaleIcon } from "@/shared/ui/icons";
import type { ScoreboardColumn, ScoreboardGroup } from "./scoreboard-columns";

// Mirrors CUSTOM_METRIC_PREFIX in ragson_sdk/evaluation/schemas.py.
export const CUSTOM_METRIC_PREFIX = "custom:";

export const CUSTOM_GROUP_ID = "evaluators";

/** Experiments saved before evaluators have none. */
export const evaluatorsOf = (experiment: {
	evaluators?: StoredEvaluator[];
}): readonly StoredEvaluator[] => experiment.evaluators ?? [];

export const isCustomMetric = (metric: string): boolean =>
	metric.startsWith(CUSTOM_METRIC_PREFIX);

export const customMetricOf = (evaluator: StoredEvaluator): string =>
	`${CUSTOM_METRIC_PREFIX}${evaluator.evaluator_id}`;

export const evaluatorOfMetric = (
	metric: string,
	evaluators: readonly StoredEvaluator[],
): StoredEvaluator | undefined =>
	evaluators.find((evaluator) => customMetricOf(evaluator) === metric);

/** The evaluator name; a key whose evaluator was not stored shows its raw id. */
export const customMetricLabel = (
	metric: string,
	evaluators: readonly StoredEvaluator[],
): string =>
	evaluatorOfMetric(metric, evaluators)?.name ??
	metric.slice(CUSTOM_METRIC_PREFIX.length);

const customColumn = (
	metric: string,
	evaluators: readonly StoredEvaluator[],
): ScoreboardColumn => {
	const evaluator = evaluatorOfMetric(metric, evaluators);
	return {
		id: metric,
		metric,
		label: customMetricLabel(metric, evaluators),
		description:
			evaluator?.description ||
			evaluator?.pass_criterion ||
			"A metric that you added to this experiment.",
		direction: "higher",
		format: "percent",
		statistic: "mean",
	};
};

/** One column per evaluator of the experiment, then any other custom key its scorecards hold. */
export function customScoreboardGroup(
	evaluators: readonly StoredEvaluator[],
	scoredMetrics: readonly string[],
): ScoreboardGroup | null {
	const metrics = [
		...new Set([
			...evaluators.map(customMetricOf),
			...scoredMetrics.filter(isCustomMetric),
		]),
	];
	if (metrics.length === 0) return null;
	return {
		id: CUSTOM_GROUP_ID,
		label: "Your metrics",
		icon: ScaleIcon,
		columns: metrics.map((metric) => customColumn(metric, evaluators)),
	};
}
