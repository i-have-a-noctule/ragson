import type { ExecutionKind, ExecutionSummary } from "./history-types";

export const KIND_LABELS: Record<ExecutionKind, string> = {
	batch: "Comparison",
	evaluation: "Dataset evaluation",
	single: "Single run",
};

const OPENABLE_KINDS: ReadonlySet<ExecutionKind> = new Set(["batch", "single"]);
const MAX_RECENT_RUNS = 6;

export const isCompleted = (summary: ExecutionSummary) =>
	summary.status === "completed";

export const recentOpenableRuns = (summaries: ExecutionSummary[]) =>
	summaries
		.filter((summary) => OPENABLE_KINDS.has(summary.kind))
		.slice(0, MAX_RECENT_RUNS);

export function describeChecks(
	summary: ExecutionSummary,
): { allPassed: boolean; label: string } | null {
	if (summary.scored_count === 0) return null;
	return {
		allPassed: summary.passed_count === summary.scored_count,
		label: `${summary.passed_count} of ${summary.scored_count} passed`,
	};
}
