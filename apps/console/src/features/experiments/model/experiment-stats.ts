import type { ExperimentSummary } from "./experiment-types";

export interface ExperimentStats {
	total: number;
	active: number;
	completed: number;
	failed: number;
	cancelled: number;
}

/** Counts for the stat tiles of Experiments and Runs: active means running or queued. */
export function experimentStats(
	experiments: readonly Pick<ExperimentSummary, "status">[],
): ExperimentStats {
	const stats = {
		total: experiments.length,
		active: 0,
		completed: 0,
		failed: 0,
		cancelled: 0,
	};
	for (const { status } of experiments) {
		if (status === "completed") stats.completed += 1;
		else if (status === "failed") stats.failed += 1;
		else if (status === "cancelled") stats.cancelled += 1;
		else stats.active += 1;
	}
	return stats;
}
