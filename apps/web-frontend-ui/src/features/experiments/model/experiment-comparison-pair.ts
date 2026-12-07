import type { ExperimentSummary } from "./experiment-types";

export interface ComparisonPair {
	experimentId: string;
	baselineExperimentId: string;
}

/** Two selected experiments open as a comparison: the older one is the baseline. Any other count has no pair. */
export function comparisonPair(
	selected: readonly Pick<ExperimentSummary, "experiment_id" | "created_at">[],
): ComparisonPair | null {
	if (selected.length !== 2) return null;
	const [older, newer] = [...selected].sort((left, right) =>
		left.created_at.localeCompare(right.created_at),
	);
	return {
		experimentId: newer.experiment_id,
		baselineExperimentId: older.experiment_id,
	};
}
