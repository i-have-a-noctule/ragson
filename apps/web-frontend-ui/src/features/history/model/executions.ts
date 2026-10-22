import type { ExecutionKind, ExecutionSummary } from "./history-types";

const OPENABLE_KINDS: ReadonlySet<ExecutionKind> = new Set(["batch", "single"]);
const MAX_RECENT_RUNS = 6;

export const recentOpenableRuns = (summaries: ExecutionSummary[]) =>
	summaries
		.filter((summary) => OPENABLE_KINDS.has(summary.kind))
		.slice(0, MAX_RECENT_RUNS);
