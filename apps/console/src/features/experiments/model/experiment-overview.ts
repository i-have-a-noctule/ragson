import { isExperimentActive } from "./experiment-status";
import type { Experiment, ExperimentSummary } from "./experiment-types";

type Summary = Pick<ExperimentSummary, "status">;

/**
 * The latest finished experiment when it failed. The list arrives newest first, so a failure
 * that a newer finished experiment follows is old news and needs no attention.
 */
export const latestFailed = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => {
	const latestFinished = experiments.find(
		(experiment) =>
			experiment.status === "completed" || experiment.status === "failed",
	);
	return latestFinished?.status === "failed" ? latestFinished : undefined;
};

export const activeExperiments = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => experiments.filter((experiment) => isExperimentActive(experiment.status));

export function firstRunError(experiment: Pick<Experiment, "cases">) {
	for (const caseResult of experiment.cases) {
		for (const run of caseResult.runs) {
			if (run.error) return run.error;
		}
	}
	return null;
}
