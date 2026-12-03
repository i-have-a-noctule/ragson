import { expect, test } from "vitest";

import { runTotals, strategyUsage } from "./run-totals";

test("sums answers and checks and counts failed runs", () => {
	expect(
		runTotals([
			{ run_count: 3, scored_count: 3, passed_count: 2, status: "completed" },
			{ run_count: 1, scored_count: 0, passed_count: 0, status: "failed" },
		]),
	).toEqual({ runs: 2, answers: 4, scored: 3, passed: 2, failed: 1 });
	expect(runTotals([])).toEqual({
		runs: 0,
		answers: 0,
		scored: 0,
		passed: 0,
		failed: 0,
	});
});

test("counts each run once per architecture, most used first", () => {
	expect(
		strategyUsage([
			{ strategies: ["simple"] },
			{ strategies: ["hybrid_bm25", "simple", "simple"] },
			{ strategies: [] },
		]),
	).toEqual([
		{ strategy: "simple", runCount: 2 },
		{ strategy: "hybrid_bm25", runCount: 1 },
	]);
});
