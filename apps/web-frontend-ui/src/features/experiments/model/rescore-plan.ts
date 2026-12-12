import { type EvaluatorChoice, isSameChoiceSet } from "@/features/evaluators";

/** The body evaluators of a re-score: none when the set is unchanged, so the server keeps its copies. */
export const rescoreEvaluatorsOf = (
	chosen: readonly EvaluatorChoice[],
	stored: readonly EvaluatorChoice[],
): EvaluatorChoice[] | null =>
	isSameChoiceSet(chosen, stored) ? null : [...chosen];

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
