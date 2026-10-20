import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";

import { isNotFound, messageOf } from "@/shared/api/api-error";
import { api, dataOf } from "@/shared/api/client";
import { FAST_POLL_INTERVAL_MS } from "@/shared/api/polling";
import {
	type BatchSubmissionRecord,
	isJobEnded,
	liveRunOf,
	type PollFailure,
} from "../model/playground-runs";
import type { Run } from "../model/playground-types";

const MAXIMUM_POLL_RETRIES = 2;

export const playgroundKeys = {
	all: ["playground"] as const,
	batch: (jobId: string) => [...playgroundKeys.all, "batch", jobId] as const,
	submission: (jobId: string) =>
		[...playgroundKeys.all, "submission", jobId] as const,
};

// Jobs live in the backend's memory, so a finished snapshot is kept for the whole session.
export const batchQueryOptions = (jobId: string) =>
	queryOptions({
		queryKey: playgroundKeys.batch(jobId),
		queryFn: async () =>
			dataOf(
				await api.GET("/rag/batch/{job_id}", {
					params: { path: { job_id: jobId } },
				}),
			),
		refetchInterval: (query) =>
			query.state.status === "error" || isJobEnded(query.state.data)
				? false
				: FAST_POLL_INTERVAL_MS,
		retry: (failureCount, error) =>
			!isNotFound(error) && failureCount < MAXIMUM_POLL_RETRIES,
		retryDelay: FAST_POLL_INTERVAL_MS,
		staleTime: (query) =>
			isJobEnded(query.state.data) ? Number.POSITIVE_INFINITY : 0,
		gcTime: Number.POSITIVE_INFINITY,
	});

export const batchSubmissionQueryOptions = (jobId: string) =>
	queryOptions<BatchSubmissionRecord>({
		queryKey: playgroundKeys.submission(jobId),
		queryFn: skipToken,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
	});

function pollFailureOf(error: unknown): PollFailure {
	return isNotFound(error)
		? { kind: "job_lost" }
		: { kind: "unreachable", message: messageOf(error, "") };
}

export function useLiveRun(jobId: string | undefined): Run | null {
	const batch = useQuery({
		...batchQueryOptions(jobId ?? ""),
		enabled: jobId !== undefined,
	});
	const submission = useQuery({
		...batchSubmissionQueryOptions(jobId ?? ""),
		enabled: jobId !== undefined,
	});
	if (jobId === undefined) return null;
	const pollFailure = batch.isError ? pollFailureOf(batch.error) : null;
	const endedAtMs = isJobEnded(batch.data)
		? batch.dataUpdatedAt
		: pollFailure
			? batch.errorUpdatedAt
			: null;
	return liveRunOf({
		jobId,
		submission: submission.data,
		snapshot: batch.data,
		pollFailure,
		endedAtMs,
	});
}
