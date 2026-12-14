import type { ExperimentSummary } from "./experiment-types";

/**
 * The contenders of a saved experiment as one line, by the names that say what each one changed.
 * An experiment saved before the list carried names falls back to its architecture labels.
 */
export const contendersSummary = (
	experiment: Pick<ExperimentSummary, "contender_names" | "strategies">,
	architectureLabel: (
		strategy: ExperimentSummary["strategies"][number],
	) => string,
): string =>
	(experiment.contender_names.length > 0
		? experiment.contender_names
		: experiment.strategies.map(architectureLabel)
	).join(", ");
