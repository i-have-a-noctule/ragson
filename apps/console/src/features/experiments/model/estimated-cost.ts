import type { Experiment, StrategyRun } from "./experiment-types";

export const ESTIMATED_COST_NOTE =
	"≈ is the API price of the tokens. A ChatGPT plan covers them, so you did not pay this amount.";

export const hasEstimatedCost = (run: StrategyRun): boolean =>
	(run.result?.token_usage ?? run.usage)?.cost_is_estimated ?? false;

/** The contenders whose cost is an API price, because a plan covers their tokens. */
export const estimatedContendersOf = (
	experiment: Pick<Experiment, "cases">,
): ReadonlySet<string> =>
	new Set(
		experiment.cases
			.flatMap(({ runs }) => runs)
			.filter(hasEstimatedCost)
			.map((run) => run.contender_id),
	);
