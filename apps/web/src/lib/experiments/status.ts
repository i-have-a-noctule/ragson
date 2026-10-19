import type { JobStatus, RunStatus } from '../schemas';
import type { Experiment } from './schemas';

const ACTIVE_STATUSES: ReadonlySet<JobStatus> = new Set(['pending', 'running']);
const FINISHED_RUN_STATUSES: ReadonlySet<RunStatus> = new Set(['done', 'failed']);

export const EXPERIMENT_STATUS_PILLS: Record<JobStatus, { status: RunStatus; label: string }> = {
	pending: { status: 'pending', label: 'Queued' },
	running: { status: 'running', label: 'Running' },
	completed: { status: 'done', label: 'Completed' },
	failed: { status: 'failed', label: 'Failed' },
};

export const isExperimentActive = (status: JobStatus) => ACTIVE_STATUSES.has(status);

export function experimentProgress(experiment: Experiment) {
	const runs = experiment.cases.flatMap((caseResult) => caseResult.runs);
	return {
		finishedRuns: runs.filter((run) => FINISHED_RUN_STATUSES.has(run.status)).length,
		totalRuns: runs.length,
	};
}
