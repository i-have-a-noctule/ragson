import { expect, test } from "vitest";
import type { MetricSummary, StrategyScorecard } from "./experiment-types";
import {
	bestContenderOf,
	isUnitInterval,
	SCOREBOARD_GROUPS,
	visibleGroups,
} from "./scoreboard-columns";

const summary = (
	mean: number,
	percentile90: number | null = null,
): MetricSummary => ({
	mean,
	confidence_interval_low: mean,
	confidence_interval_high: mean,
	sample_count: 4,
	percentile_90: percentile90,
});

const scorecard = (
	contenderId: string,
	metrics: StrategyScorecard["metrics"],
): StrategyScorecard => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	fallback_runs: 0,
	metrics,
});

const columnOf = (id: string) => {
	const found = SCOREBOARD_GROUPS.flatMap((group) => group.columns).find(
		(candidate) => candidate.id === id,
	);
	if (!found) throw new Error(`no column ${id}`);
	return found;
};

const scorecards = [
	scorecard("fast", {
		latency_ms: summary(800, 1200),
		correctness_probability: summary(0.6),
	}),
	scorecard("right", {
		latency_ms: summary(2000, 2600),
		correctness_probability: summary(0.9),
	}),
];

test("the best contender is the lowest latency and the highest correctness", () => {
	expect(bestContenderOf(columnOf("latency_ms"), scorecards)).toBe("fast");
	expect(
		bestContenderOf(columnOf("latency_ms:percentile_90"), scorecards),
	).toBe("fast");
	expect(bestContenderOf(columnOf("correctness_probability"), scorecards)).toBe(
		"right",
	);
	expect(
		bestContenderOf(
			columnOf("correctness_probability"),
			scorecards.slice(0, 1),
		),
	).toBeNull();
});

test("an old experiment shows only the columns it has values for", () => {
	const old = [scorecard("old", { latency_ms: summary(900) })];
	expect(
		visibleGroups(old).map((group) => [
			group.id,
			group.columns.map((scoreColumn) => scoreColumn.id),
		]),
	).toEqual([["cost", ["latency_ms"]]]);
});

test("only scores in [0, 1] get a meter", () => {
	expect(isUnitInterval(columnOf("correctness_probability"))).toBe(true);
	expect(isUnitInterval(columnOf("latency_ms"))).toBe(false);
	expect(isUnitInterval(columnOf("unsupported_figure_count"))).toBe(false);
	expect(isUnitInterval(columnOf("cost_usd"))).toBe(false);
});

test("a shared best value marks no contender as the best", () => {
	const tied = [
		scorecard("a", { gate_pass_rate: summary(1) }),
		scorecard("b", { gate_pass_rate: summary(1) }),
	];
	expect(bestContenderOf(columnOf("gate_pass_rate"), tied)).toBeNull();
});
