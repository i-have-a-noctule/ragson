import { type EvaluatorChoice, isSameChoiceSet } from "@/features/evaluators";
import type { RescoreRequest, ScoringSwitches } from "./experiment-types";
import { isScoringChanged } from "./scoring-switches";

export interface ScoringChoice {
	evaluators: readonly EvaluatorChoice[];
	scoring: ScoringSwitches;
}

/** Only what changed: the server keeps its stored copy of everything the body leaves out. */
export function rescoreBodyOf(
	chosen: ScoringChoice,
	stored: ScoringChoice,
): RescoreRequest {
	return {
		...(!isSameChoiceSet(chosen.evaluators, stored.evaluators) && {
			evaluators: [...chosen.evaluators],
		}),
		...(isScoringChanged(chosen.scoring, stored.scoring) && {
			scoring: chosen.scoring,
		}),
	};
}

/** A choice that turns the last paid score off still has a re-score to run. */
export const hasNothingToRescore = (
	callsPerAnswer: number,
	chosen: ScoringChoice,
	stored: ScoringChoice,
): boolean =>
	callsPerAnswer === 0 &&
	Object.keys(rescoreBodyOf(chosen, stored)).length === 0;

export const choicesOfStored = (
	stored: readonly EvaluatorChoice[],
): EvaluatorChoice[] =>
	stored.map(({ source, evaluator_id }) => ({ source, evaluator_id }));

/** "60 answers × 3 calls = 180 decision calls". */
export function describeRescoreCalls(
	answerCount: number,
	callsPerAnswer: number,
): string {
	const callWord = callsPerAnswer === 1 ? "call" : "calls";
	const total = answerCount * callsPerAnswer;
	const answerWord = answerCount === 1 ? "answer" : "answers";
	const totalWord = total === 1 ? "decision call" : "decision calls";
	return `${answerCount} ${answerWord} × ${callsPerAnswer} ${callWord} = ${total} ${totalWord}`;
}
