import { expect, test } from "vitest";
import type { MetricSummary, StrategyScorecard } from "./experiment-types";
import { latencyStatistics } from "./latency-statistics";

const summary = (mean: number, percentile90: number): MetricSummary => ({
	mean,
	confidence_interval_low: mean,
	confidence_interval_high: mean,
	sample_count: 10,
	percentile_50: mean,
	percentile_90: percentile90,
	percentile_99: percentile90,
});

test("the total row reads the latency summary and the components sort slowest first", () => {
	const scorecard: StrategyScorecard = {
		contender_id: "hybrid",
		strategy: "hybrid_bm25",
		index_id: "default",
		fallback_runs: 0,
		metrics: { latency_ms: summary(1400, 2600) },
		stage_latency: {
			vector_search: summary(100, 180),
			answer_generation: summary(900, 1700),
			unattributed: summary(400, 700),
		},
	};

	const statistics = latencyStatistics(scorecard);

	expect(statistics.total?.percentile90).toBe(
		scorecard.metrics.latency_ms?.percentile_90,
	);
	expect(statistics.components.map((row) => row.component)).toEqual([
		"answer_generation",
		"unattributed",
		"vector_search",
	]);
});

test("an old scorecard has a total and no components", () => {
	const statistics = latencyStatistics({
		contender_id: "old",
		strategy: "simple",
		index_id: "default",
		fallback_runs: 0,
		metrics: {},
	});
	expect(statistics).toEqual({ total: null, components: [] });
});
