import { useCallback, useEffect, useState } from 'react';
import { getBatch, messageOf, submitBatch } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { describeRunSettings, describeStoredRun, storedSnapshot } from '@/lib/run/requests';
import type { Run } from '@/lib/run/schemas';
import type { BatchJobSnapshot, BatchRequest, ExecutionRecord } from '@/lib/schemas';

const POLL_INTERVAL_MS = 1000;
const RUN_CLOCK_INTERVAL_MS = 1000;
const MAX_CONSECUTIVE_POLL_FAILURES = 3;
const HTTP_NOT_FOUND = 404;
const JOB_LOST_MESSAGE =
	'The backend no longer has this job. It keeps jobs in memory, so it was probably restarted. Run the comparison again.';

const snapshotSignature = (snapshot: BatchJobSnapshot | null) =>
	snapshot ? `${snapshot.status}|${snapshot.runs.map((run) => run.status).join()}` : '';

const isJobEnded = (snapshot: BatchJobSnapshot) =>
	snapshot.status === 'completed' || snapshot.status === 'failed';

function withSnapshot(run: Run, snapshot: BatchJobSnapshot): Run {
	const isUnchanged = snapshotSignature(snapshot) === snapshotSignature(run.view.snapshot);
	const finishedAt = isJobEnded(snapshot) ? performance.now() : null;
	if (isUnchanged && finishedAt === null) return run;
	return { ...run, finishedAt, view: { ...run.view, snapshot } };
}

const withFatalError = (run: Run, fatalError: string): Run => ({
	...run,
	finishedAt: performance.now(),
	view: { ...run.view, fatalError },
});

function pollFailureMessage(error: unknown, consecutiveFailures: number): string | null {
	const jobWasLost = error instanceof ApiError && error.status === HTTP_NOT_FOUND;
	if (jobWasLost) return JOB_LOST_MESSAGE;
	if (consecutiveFailures < MAX_CONSECUTIVE_POLL_FAILURES) return null;
	const backendMessage = error instanceof ApiError ? error.message : '';
	return `Lost contact with the backend while waiting for results. ${backendMessage}`.trim();
}

export function useExperimentRun() {
	const [run, setRun] = useState<Run | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [, setClockTick] = useState(0);
	const pollingJobId = run && run.finishedAt === null ? run.jobId : null;

	useEffect(() => {
		if (pollingJobId === null) return;
		let consecutiveFailures = 0;
		let pollTimer: number | undefined;
		let isCancelled = false;
		const updateCurrentRun = (update: (currentRun: Run) => Run) =>
			setRun((currentRun) => (currentRun?.jobId === pollingJobId ? update(currentRun) : currentRun));
		const poll = async () => {
			try {
				const snapshot = await getBatch(pollingJobId);
				if (isCancelled) return;
				consecutiveFailures = 0;
				updateCurrentRun((currentRun) => withSnapshot(currentRun, snapshot));
				if (isJobEnded(snapshot)) return;
			} catch (error) {
				if (isCancelled) return;
				consecutiveFailures += 1;
				const fatalError = pollFailureMessage(error, consecutiveFailures);
				if (fatalError) {
					updateCurrentRun((currentRun) => withFatalError(currentRun, fatalError));
					return;
				}
			}
			pollTimer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
		};
		void poll();
		const clockTimer = window.setInterval(() => setClockTick((tick) => tick + 1), RUN_CLOCK_INTERVAL_MS);
		return () => {
			isCancelled = true;
			window.clearTimeout(pollTimer);
			window.clearInterval(clockTimer);
		};
	}, [pollingJobId]);

	const start = useCallback(
		async (batch: BatchRequest, indexDescriptions: Record<string, string>): Promise<string | null> => {
			setIsSubmitting(true);
			try {
				const submission = await submitBatch(batch);
				setRun({
					jobId: submission.job_id,
					view: {
						query: batch.query,
						strategies: batch.strategies,
						indexIds: batch.index_ids,
						indexDescriptions,
						settingsLine: describeRunSettings(batch),
						snapshot: null,
						fatalError: null,
					},
					startedAt: performance.now(),
					finishedAt: null,
					savedAt: null,
				});
				return null;
			} catch (error) {
				return messageOf(error, 'The comparison could not start.');
			} finally {
				setIsSubmitting(false);
			}
		},
		[],
	);

	const showStored = useCallback((record: ExecutionRecord, indexDescriptions: Record<string, string>) => {
		const snapshot = storedSnapshot(record);
		if (!snapshot) return false;
		setRun({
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
			startedAt: 0,
			finishedAt: 0,
			savedAt: record.summary.created_at,
		});
		return true;
	}, []);

	const clear = useCallback(() => setRun(null), []);

	const isRunning = isSubmitting || pollingJobId !== null;
	return { run, isRunning, start, showStored, clear };
}
