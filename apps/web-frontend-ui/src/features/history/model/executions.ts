import { ApiError } from "@/shared/api/errors";
import type { ExecutionKind, ExecutionSummary } from "./history-types";

const OPENABLE_KINDS: ReadonlySet<ExecutionKind> = new Set(["batch", "single"]);
const MAX_RECENT_RUNS = 6;
// rag_server/api/history answers 410 Gone for a run saved in a format this version cannot read.
const UNREADABLE_RUN_STATUS = 410;

export const questionRuns = (summaries: readonly ExecutionSummary[]) =>
	summaries.filter((summary) => OPENABLE_KINDS.has(summary.kind));

export const recentOpenableRuns = (summaries: ExecutionSummary[]) =>
	questionRuns(summaries).slice(0, MAX_RECENT_RUNS);

export const isUnreadableRunError = (error: unknown) =>
	error instanceof ApiError && error.status === UNREADABLE_RUN_STATUS;

export const countLabel = (
	count: number,
	singular: string,
	plural = `${singular}s`,
) => `${count} ${count === 1 ? singular : plural}`;

export interface RunVerdict {
	label: string;
	allFailed: boolean;
}

/** "7 of 7 passed" for a run with scored answers; null when nothing was scored. */
export function runVerdict(
	summary: Pick<ExecutionSummary, "scored_count" | "passed_count">,
): RunVerdict | null {
	if (summary.scored_count === 0) return null;
	return {
		label: `${summary.passed_count} of ${summary.scored_count} passed`,
		allFailed: summary.passed_count === 0,
	};
}
