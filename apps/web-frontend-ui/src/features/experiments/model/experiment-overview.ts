import { isExperimentActive } from "./experiment-status";
import type {
	Experiment,
	ExperimentSummary,
	StrategyScorecard,
} from "./experiment-types";

/** Scorecard metric names, a wire contract with the backend's evaluation metrics. */
export const OVERVIEW_METRICS = [
	{ key: "correctness_probability", label: "Correctness" },
	{ key: "source_recall", label: "Source recall" },
	{ key: "sentence_support", label: "Sentence support" },
] as const;

export type OverviewMetricKey = (typeof OVERVIEW_METRICS)[number]["key"];

export interface OverviewMetricCell {
	mean: number;
	isBest: boolean;
}

export interface OverviewScorecardRow {
	scorecard: StrategyScorecard;
	metrics: Partial<Record<OverviewMetricKey, OverviewMetricCell>>;
}

type Summary = Pick<ExperimentSummary, "status">;

/** The list arrives newest first, so the first match is the latest one. */
export const latestCompleted = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => experiments.find((experiment) => experiment.status === "completed");

export const latestFailed = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => experiments.find((experiment) => experiment.status === "failed");

export const activeExperiments = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => experiments.filter((experiment) => isExperimentActive(experiment.status));

/** Each metric's mean per scorecard, marking the highest one (scores are higher-is-better). */
export function overviewScorecardRows(
	scorecards: readonly StrategyScorecard[],
): OverviewScorecardRow[] {
	const best = new Map<OverviewMetricKey, number>();
	for (const { key } of OVERVIEW_METRICS) {
		for (const scorecard of scorecards) {
			const mean = scorecard.metrics[key]?.mean;
			if (mean !== undefined && mean > (best.get(key) ?? -1))
				best.set(key, mean);
		}
	}
	return scorecards.map((scorecard) => {
		const metrics: OverviewScorecardRow["metrics"] = {};
		for (const { key } of OVERVIEW_METRICS) {
			const mean = scorecard.metrics[key]?.mean;
			if (mean !== undefined)
				metrics[key] = {
					mean,
					isBest: scorecards.length > 1 && mean === best.get(key),
				};
		}
		return { scorecard, metrics };
	});
}

export function firstRunError(experiment: Pick<Experiment, "cases">) {
	for (const caseResult of experiment.cases) {
		for (const run of caseResult.runs) {
			if (run.error) return run.error;
		}
	}
	return null;
}
