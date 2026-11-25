import type {
	Experiment,
	ExperimentSummary,
	JobStatus,
	RunStatus,
} from "./experiment-types";

const FINISHED_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
	"done",
	"failed",
]);

export const EXPERIMENT_STATUS_PILLS: Record<
	JobStatus,
	{ status: RunStatus; label: string }
> = {
	pending: { status: "pending", label: "Queued" },
	running: { status: "running", label: "Running" },
	completed: { status: "done", label: "Completed" },
	failed: { status: "failed", label: "Failed" },
};

export const isExperimentActive = (status: JobStatus) =>
	status === "pending" || status === "running";

export function experimentProgress(experiment: Pick<Experiment, "cases">) {
	const runs = experiment.cases.flatMap((caseResult) => caseResult.runs);
	return {
		finishedRuns: runs.filter((run) => FINISHED_RUN_STATUSES.has(run.status))
			.length,
		totalRuns: runs.length,
		failedRuns: runs.filter((run) => run.status === "failed").length,
	};
}

export const comparableExperiments = <
	Candidate extends Pick<
		ExperimentSummary,
		"experiment_id" | "status" | "knowledge_base_id"
	>,
>(
	candidates: Candidate[],
	experiment: Pick<Experiment, "experiment_id" | "knowledge_base_id">,
) =>
	candidates.filter(
		(candidate) =>
			candidate.experiment_id !== experiment.experiment_id &&
			candidate.status === "completed" &&
			candidate.knowledge_base_id === experiment.knowledge_base_id,
	);
