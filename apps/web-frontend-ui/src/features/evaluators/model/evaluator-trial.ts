import type { EvaluatorTrialAnswer } from "./evaluator-types";

/** The built-in sample answers of the server: a good one and a bad one. */
export const SAMPLE_ANSWER_COUNT = 2;

export type TrialTarget =
	| { kind: "samples" }
	| { kind: "answer"; answer: EvaluatorTrialAnswer | null };

export type TrialTargetKind = TrialTarget["kind"];

/** One decision call per answer the trial scores. */
export const trialCallCount = (target: TrialTarget): number =>
	target.kind === "samples" ? SAMPLE_ANSWER_COUNT : 1;

export const isTrialReady = (target: TrialTarget): boolean =>
	target.kind === "samples" || target.answer !== null;

export function trialActionLabel(target: TrialTarget): string {
	const count = trialCallCount(target);
	return target.kind === "samples"
		? `Try on ${count} sample answers`
		: "Try on this answer";
}

export const trialCallText = (count: number): string =>
	count === 1 ? "1 decision call" : `${count} decision calls`;
