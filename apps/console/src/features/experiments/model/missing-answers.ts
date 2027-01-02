import type { Experiment, StrategyRun } from "./experiment-types";

/** A run that a stop or a cancel ended, or an answer that nobody evaluated yet. */
const isMissing = (run: StrategyRun) =>
	run.status === "cancelled" ||
	run.status === "pending" ||
	(run.status === "done" && !run.evaluation && !run.evaluation_error);

/** The runs that Resume would do, in the same words as the server counts them. */
export const missingAnswersOf = (experiment: Pick<Experiment, "cases">) =>
	experiment.cases.flatMap(({ runs }) => runs).filter(isMissing).length;
