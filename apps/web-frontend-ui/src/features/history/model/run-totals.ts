import type { ExecutionSummary } from "./history-types";

type Strategy = ExecutionSummary["strategies"][number];

export interface RunTotals {
	runs: number;
	answers: number;
	scored: number;
	passed: number;
	failed: number;
}

export interface StrategyUsage {
	strategy: Strategy;
	runCount: number;
}

/** Totals over the saved runs the history list returned. */
export function runTotals(
	summaries: readonly Pick<
		ExecutionSummary,
		"run_count" | "scored_count" | "passed_count" | "status"
	>[],
): RunTotals {
	const totals = {
		runs: summaries.length,
		answers: 0,
		scored: 0,
		passed: 0,
		failed: 0,
	};
	for (const summary of summaries) {
		totals.answers += summary.run_count;
		totals.scored += summary.scored_count;
		totals.passed += summary.passed_count;
		if (summary.status === "failed") totals.failed += 1;
	}
	return totals;
}

/** How many saved runs included each architecture, most used first. */
export function strategyUsage(
	summaries: readonly Pick<ExecutionSummary, "strategies">[],
): StrategyUsage[] {
	const counts = new Map<Strategy, number>();
	for (const { strategies } of summaries) {
		for (const strategy of new Set(strategies)) {
			counts.set(strategy, (counts.get(strategy) ?? 0) + 1);
		}
	}
	return [...counts]
		.map(([strategy, runCount]) => ({ strategy, runCount }))
		.sort((left, right) => right.runCount - left.runCount);
}
