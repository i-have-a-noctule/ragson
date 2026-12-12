import type { ScoringSwitches } from "./experiment-types";

export const SCORE_EVERYTHING: ScoringSwitches = {
	judge: true,
	context_similarity: true,
	hallucination_check: true,
};

export interface ScoringSwitchInfo {
	key: keyof ScoringSwitches;
	title: string;
	hint: string;
	cost: string;
}

export const SCORING_SWITCHES: readonly ScoringSwitchInfo[] = [
	{
		key: "judge",
		title: "Judge",
		hint: "Scores Correct, Complete, Faithful and Relevant.",
		cost: "1 decision call per answer",
	},
	{
		key: "context_similarity",
		title: "Context similarity",
		hint: "Compares the question with its passages and finds over-refusals.",
		cost: "2 embedding requests per answer",
	},
	{
		key: "hallucination_check",
		title: "Hallucination check",
		hint: "Marks the parts of an answer that no passage supports.",
		cost: "1 local model pass per answer",
	},
];

export const isScoringChanged = (
	current: ScoringSwitches,
	stored: ScoringSwitches,
): boolean => SCORING_SWITCHES.some(({ key }) => current[key] !== stored[key]);

/** The checks that decide the winner with no judge; the figures check costs nothing, so it always runs. */
export const decidingChecks = (scoring: ScoringSwitches): string[] => [
	"unsupported figures",
	...(scoring.context_similarity ? ["context similarity"] : []),
	...(scoring.hallucination_check ? ["hallucinations"] : []),
];

export const describeScoring = (scoring: ScoringSwitches): string =>
	SCORING_SWITCHES.map(
		({ key, title }) => `${title} ${scoring[key] ? "on" : "off"}`,
	).join(" · ");
