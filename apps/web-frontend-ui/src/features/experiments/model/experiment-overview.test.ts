import { expect, test } from "vitest";

import {
	activeExperiments,
	firstRunError,
	latestCompleted,
	latestFailed,
	overviewScorecardRows,
} from "./experiment-overview";
import type { StrategyRun, StrategyScorecard } from "./experiment-types";

const metric = (mean: number) => ({
	mean,
	confidence_interval_low: mean,
	confidence_interval_high: mean,
	sample_count: 1,
});

const scorecard = (
	strategy: StrategyScorecard["strategy"],
	correctness: number,
	sourceRecall?: number,
): StrategyScorecard => ({
	contender_id: strategy,
	strategy,
	index_id: "default",
	metrics: {
		correctness_probability: metric(correctness),
		...(sourceRecall === undefined
			? {}
			: { source_recall: metric(sourceRecall) }),
	},
});

const run = (error: string | null): StrategyRun => ({
	contender_id: "contender-1",
	strategy: "simple",
	index_id: "default",
	status: error ? "failed" : "done",
	error,
});

test("picks the newest experiment with each status", () => {
	const experiments = [
		{ experiment_id: "a", status: "running" as const },
		{ experiment_id: "b", status: "failed" as const },
		{ experiment_id: "c", status: "completed" as const },
		{ experiment_id: "d", status: "completed" as const },
		{ experiment_id: "e", status: "pending" as const },
	];
	expect(latestCompleted(experiments)?.experiment_id).toBe("c");
	expect(latestFailed(experiments)?.experiment_id).toBe("b");
	expect(
		activeExperiments(experiments).map(({ experiment_id }) => experiment_id),
	).toEqual(["a", "e"]);
	expect(latestFailed([])).toBeUndefined();
});

test("marks the best mean of each metric and skips missing metrics", () => {
	const rows = overviewScorecardRows([
		scorecard("simple", 0.7, 0.9),
		scorecard("hybrid_bm25", 0.8),
	]);
	expect(rows[0].metrics).toEqual({
		correctness_probability: { mean: 0.7, isBest: false },
		source_recall: { mean: 0.9, isBest: true },
	});
	expect(rows[1].metrics).toEqual({
		correctness_probability: { mean: 0.8, isBest: true },
	});
});

test("never marks a lone scorecard as best", () => {
	const [row] = overviewScorecardRows([scorecard("simple", 0.7)]);
	expect(row.metrics.correctness_probability?.isBest).toBe(false);
});

test("finds the first run error of an experiment", () => {
	const caseResult = (runs: StrategyRun[]) => ({
		case: {
			case_id: "1",
			question: "q",
			expected_answer: "",
			expected_source_paths: [],
		},
		runs,
	});
	expect(
		firstRunError({
			cases: [
				caseResult([run(null)]),
				caseResult([run("Groq 401"), run("later")]),
			],
		}),
	).toBe("Groq 401");
	expect(firstRunError({ cases: [caseResult([run(null)])] })).toBeNull();
});
