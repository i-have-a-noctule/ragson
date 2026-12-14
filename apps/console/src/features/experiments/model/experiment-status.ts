import type {
	Experiment,
	ExperimentSummary,
	JobStatus,
	RunStatus,
} from "./experiment-types";

export const EXPERIMENT_STATUS_PILLS: Record<
	JobStatus,
	{ status: RunStatus; label: string }
> = {
	pending: { status: "pending", label: "Queued" },
	running: { status: "running", label: "Running" },
	completed: { status: "done", label: "Completed" },
	failed: { status: "failed", label: "Failed" },
	cancelled: { status: "cancelled", label: "Cancelled" },
};

// Mirrors RESCORE_CANCELLED_REASON in ragson_server/application/jobs/service.py.
const RESCORE_CANCELLED_REASON = "the re-score was cancelled";

export const isRescoreCancelled = (
	experiment: Pick<Experiment, "rescore_error">,
) => experiment.rescore_error === RESCORE_CANCELLED_REASON;

export const isExperimentActive = (status: JobStatus) =>
	status === "pending" || status === "running";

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
