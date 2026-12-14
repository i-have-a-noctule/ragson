import type { EvaluatorChoice, EvaluatorEntry } from "./evaluator-types";

// Mirrors MAXIMUM_EVALUATORS in ragson_server/application/jobs/schemas.py.
export const MAXIMUM_EVALUATORS = 8;

export const choiceOf = (evaluator: EvaluatorEntry): EvaluatorChoice => ({
	source: evaluator.source,
	evaluator_id: evaluator.evaluator_id,
});

const isSameChoice = (first: EvaluatorChoice, second: EvaluatorChoice) =>
	first.source === second.source && first.evaluator_id === second.evaluator_id;

export const isChosen = (
	chosen: readonly EvaluatorChoice[],
	choice: EvaluatorChoice,
): boolean => chosen.some((candidate) => isSameChoice(candidate, choice));

/** Checks or unchecks one evaluator, in the order the user picks them. */
export function withChoiceToggled(
	chosen: readonly EvaluatorChoice[],
	choice: EvaluatorChoice,
	isChecked: boolean,
): EvaluatorChoice[] {
	if (!isChecked)
		return chosen.filter((candidate) => !isSameChoice(candidate, choice));
	return isChosen(chosen, choice) ? [...chosen] : [...chosen, choice];
}

/** Two sets are the same when they hold the same evaluators, in any order. */
export const isSameChoiceSet = (
	first: readonly EvaluatorChoice[],
	second: readonly EvaluatorChoice[],
): boolean =>
	first.length === second.length &&
	first.every((choice) => isChosen(second, choice));
