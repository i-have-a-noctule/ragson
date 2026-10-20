import type { SelectableIndex } from "@/features/knowledge-bases";
import {
	formatDateTime,
	formatInt,
	formatMs,
	formatSeconds,
	MILLISECONDS_PER_SECOND,
} from "@/shared/lib/format";
import { MAX_ANSWER_PASSAGE_CHARS } from "./answer-prompt";
import type {
	CandidateRow,
	Run,
	RunStatus,
	RunView,
	StrategyRun,
	WorkspaceView,
} from "./playground-types";
import { playgroundRuns } from "./strategy-runs";

export const WORKSPACE_VIEWS: { id: WorkspaceView; label: string }[] = [
	{ id: "overview", label: "Overview" },
	{ id: "pipelines", label: "Pipelines" },
	{ id: "evaluation", label: "Evaluation" },
];

const RAIL_STATUS_LABELS: Record<RunStatus, string> = {
	pending: "queued",
	running: "running",
	done: "done",
	failed: "failed",
};

export const workspaceViewOf = (viewId: string): WorkspaceView =>
	WORKSPACE_VIEWS.find((view) => view.id === viewId)?.id ?? "overview";

export const isFinishedRun = (strategyRun: StrategyRun) =>
	strategyRun.status === "done" || strategyRun.status === "failed";

export function describeRunStatus(run: Run, now: number): string {
	const runs = playgroundRuns(run.view);
	const finishedCount = runs.filter(
		(strategyRun) => strategyRun.status === "done",
	).length;
	const failedCount = runs.filter(
		(strategyRun) => strategyRun.status === "failed",
	).length;
	const failedNote = failedCount ? ` · ${failedCount} failed` : "";
	if (run.savedAt) {
		return `Saved run from ${formatDateTime(run.savedAt)} · ${runs.length} runs${failedNote}`;
	}
	const elapsedMs = (run.finishedAtMs ?? now) - run.startedAtMs;
	const elapsedSeconds = Math.round(elapsedMs / MILLISECONDS_PER_SECOND);
	return run.finishedAtMs === null
		? `${finishedCount + failedCount} of ${runs.length} done · ${elapsedSeconds} s elapsed${failedNote}`
		: `Finished ${finishedCount} of ${runs.length} in ${elapsedSeconds} s${failedNote}`;
}

export function describeWarmUp(view: RunView): string {
	const warmUpMs = view.snapshot?.embedding_warm_up_ms;
	if (warmUpMs == null) return "";
	return ` Before the first run, the backend embedded the question once to warm up the embedding model (${formatMs(warmUpMs)}); that time is left out of every run so the first architecture is not penalized.`;
}

export function describeRunButton(
	isRunning: boolean,
	runCount: number,
): string {
	if (isRunning) return "Running";
	return runCount === 1 ? "Run 1 pipeline" : `Run ${runCount} pipelines`;
}

export const totalChunksOf = (index: SelectableIndex): number =>
	[...index.chunksByKnowledgeBase.values()].reduce(
		(runningTotal, chunks) => runningTotal + chunks,
		0,
	);

export const characterCount = (text: string) => Array.from(text).length;

export function describePassageText(
	row: CandidateRow,
	truncatesAtLimit: boolean,
): string {
	if (row.contextRank === null) return "Text preview";
	const characters = characterCount(row.chunk.text);
	const sawTruncated =
		truncatesAtLimit && characters > MAX_ANSWER_PASSAGE_CHARS;
	const truncationText = sawTruncated
		? `, the model saw the first ${formatInt(MAX_ANSWER_PASSAGE_CHARS)}`
		: "";
	return `Text, ${formatInt(characters)} characters${truncationText}`;
}

export function describeRailRun(run: StrategyRun | undefined): string {
	if (!run) return "not in this run";
	if (run.result) {
		return `${formatSeconds(run.result.latency_ms)} · ${run.result.chunks.length} in context`;
	}
	return RAIL_STATUS_LABELS[run.status];
}
