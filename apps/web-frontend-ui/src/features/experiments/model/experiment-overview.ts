import { isExperimentActive } from "./experiment-status";
import type { Experiment, ExperimentSummary } from "./experiment-types";

type Summary = Pick<ExperimentSummary, "status">;

/** The list arrives newest first, so the first match is the latest one. */
export const latestFailed = <Candidate extends Summary>(
	experiments: readonly Candidate[],
) => experiments.find((experiment) => experiment.status === "failed");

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
