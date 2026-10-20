import {
	describeRunSettings,
	describeStoredRun,
	storedSnapshot,
} from "./batch-requests";
import type {
	BatchJobSnapshot,
	BatchRequest,
	ExecutionRecord,
	Run,
} from "./playground-types";

const JOB_LOST_MESSAGE =
	"The backend no longer has this job. It keeps jobs in memory, so it was probably restarted. Run the comparison again.";

export interface BatchSubmissionRecord {
	batch: BatchRequest;
	indexDescriptions: Record<string, string>;
	submittedAt: number;
}

export type PollFailure =
	| { kind: "job_lost" }
	| { kind: "unreachable"; message: string };

export const isJobEnded = (snapshot: BatchJobSnapshot | undefined) =>
	snapshot?.status === "completed" || snapshot?.status === "failed";

export function describePollFailure(failure: PollFailure): string {
	if (failure.kind === "job_lost") return JOB_LOST_MESSAGE;
	return `Lost contact with the backend while waiting for results. ${failure.message}`.trim();
}

interface LiveRunInput {
	jobId: string;
	submission: BatchSubmissionRecord | undefined;
	snapshot: BatchJobSnapshot | undefined;
	pollFailure: PollFailure | null;
	endedAtMs: number | null;
}

export function liveRunOf({
	jobId,
	submission,
	snapshot,
	pollFailure,
	endedAtMs,
}: LiveRunInput): Run {
	const firstResult = snapshot?.runs.find((run) => run.result)?.result;
	const startedAtMs =
		submission?.submittedAt ??
		(snapshot ? Date.parse(snapshot.created_at) : (endedAtMs ?? 0));
	return {
		jobId,
		view: {
			query: submission?.batch.query ?? firstResult?.query ?? "",
			strategies: submission?.batch.strategies ?? snapshot?.strategies ?? [],
			indexIds: submission?.batch.index_ids ?? snapshot?.index_ids ?? [],
			indexDescriptions: submission?.indexDescriptions ?? {},
			settingsLine: submission ? describeRunSettings(submission.batch) : "",
			snapshot: snapshot ?? null,
			fatalError: pollFailure ? describePollFailure(pollFailure) : null,
		},
		startedAtMs,
		finishedAtMs: endedAtMs,
		savedAt: null,
	};
}

export function storedRunOf(
	record: ExecutionRecord,
	indexDescriptions: Record<string, string>,
): Run | null {
	const snapshot = storedSnapshot(record);
	if (!snapshot) return null;
	return {
		jobId: record.summary.execution_id,
		view: {
			query: record.summary.question,
			strategies: snapshot.strategies,
			indexIds: snapshot.index_ids,
			indexDescriptions,
			settingsLine: describeStoredRun(record, snapshot),
			snapshot,
			fatalError: null,
		},
		startedAtMs: 0,
		finishedAtMs: 0,
		savedAt: record.summary.created_at,
	};
}
