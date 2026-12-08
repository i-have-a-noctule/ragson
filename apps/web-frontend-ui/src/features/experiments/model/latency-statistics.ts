import type {
	LatencyStage,
	MetricSummary,
	StrategyScorecard,
} from "./experiment-types";

export const TOTAL_LATENCY = "total";

export interface LatencyStatisticsRow {
	component: LatencyStage | typeof TOTAL_LATENCY;
	mean: number;
	percentile50: number | null;
	percentile90: number | null;
	percentile99: number | null;
	sampleCount: number;
}

const rowOf = (
	component: LatencyStatisticsRow["component"],
	summary: MetricSummary,
): LatencyStatisticsRow => ({
	component,
	mean: summary.mean,
	percentile50: summary.percentile_50 ?? null,
	percentile90: summary.percentile_90 ?? null,
	percentile99: summary.percentile_99 ?? null,
	sampleCount: summary.sample_count,
});

export interface LatencyStatistics {
	total: LatencyStatisticsRow | null;
	/** One row per latency component, the slowest first. */
	components: LatencyStatisticsRow[];
}

/** Mean and tail latency of one contender: the whole answer, then each pipeline component. */
export function latencyStatistics(
	scorecard: StrategyScorecard,
): LatencyStatistics {
	const total = scorecard.metrics.latency_ms;
	return {
		total: total ? rowOf(TOTAL_LATENCY, total) : null,
		components: Object.entries(scorecard.stage_latency ?? {})
			.map(([component, summary]) => rowOf(component, summary))
			.sort((first, second) => second.mean - first.mean),
	};
}
