import type { EvenBand, TieBreak } from "./experiment-types";
import { QUALITY_MARGIN } from "./win-rate-matrix";

// The formulas mirror ragson_sdk.evaluation.metrics.retrieval and
// ragson_server.application.experiment_reports.tournament, so each worked example shows the number
// the server would give for the same input.

const FIRST_RANK = 1;

/** The band the report sends with each pairing (EVEN_BAND in the tournament module). */
export const SAMPLE_EVEN_BAND: EvenBand = { low: 0.45, high: 0.55 };
const EVEN_CASE_SHARE = 0.5;
const EVEN_LATENCY_MS = 1;
const WORD_PATTERN = /[\p{L}\p{N}_]+/gu;

export const SAMPLE_METRIC_QUESTION =
	"How much is the daily meal allowance on a business trip?";

export const SAMPLE_RANKED_SOURCES: readonly string[] = [
	"policies/travel.md",
	"handbook/expenses.md",
	"faq/parking.md",
	"handbook/per-diem.md",
	"news/2024-offsite.md",
];

export const SAMPLE_EXPECTED_SOURCES: readonly string[] = [
	"handbook/expenses.md",
	"handbook/per-diem.md",
	"finance/meal-rates.md",
];

export const SAMPLE_EXPECTED_ANSWER =
	"The daily meal allowance is 45 euros per day of travel.";

export const SAMPLE_ANSWER =
	"Employees get a meal allowance of 45 euros per day.";

export interface RankedSource {
	rank: number;
	path: string;
	isExpected: boolean;
}

export function rankedSourcesOf(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): RankedSource[] {
	return rankedPaths.map((path, position) => ({
		rank: position + FIRST_RANK,
		path,
		isExpected: expectedPaths.includes(path),
	}));
}

export const discountOf = (rank: number) => 1 / Math.log2(rank + 1);

export function hitRateAtK(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number | null {
	if (expectedPaths.length === 0) return null;
	return rankedPaths.some((path) => expectedPaths.includes(path)) ? 1 : 0;
}

export function precisionAtK(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number | null {
	if (expectedPaths.length === 0 || rankedPaths.length === 0) return null;
	const matchedCount = rankedPaths.filter((path) =>
		expectedPaths.includes(path),
	).length;
	return matchedCount / rankedPaths.length;
}

export function sourceRecall(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number | null {
	if (expectedPaths.length === 0) return null;
	const matchedCount = expectedPaths.filter((path) =>
		rankedPaths.includes(path),
	).length;
	return matchedCount / expectedPaths.length;
}

export function reciprocalRank(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number | null {
	if (expectedPaths.length === 0) return null;
	const firstMatch = rankedSourcesOf(rankedPaths, expectedPaths).find(
		(source) => source.isExpected,
	);
	return firstMatch ? 1 / firstMatch.rank : 0;
}

export function idealDiscountedGain(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number {
	const idealHitCount =
		Math.min(expectedPaths.length, rankedPaths.length) || FIRST_RANK;
	let idealGain = 0;
	for (let rank = FIRST_RANK; rank <= idealHitCount; rank += 1) {
		idealGain += discountOf(rank);
	}
	return idealGain;
}

export function normalizedDiscountedCumulativeGain(
	rankedPaths: readonly string[],
	expectedPaths: readonly string[],
): number | null {
	if (expectedPaths.length === 0) return null;
	const discountedGain = rankedSourcesOf(rankedPaths, expectedPaths)
		.filter((source) => source.isExpected)
		.reduce((gain, source) => gain + discountOf(source.rank), 0);
	return discountedGain / idealDiscountedGain(rankedPaths, expectedPaths);
}

export const wordTokensOf = (text: string): string[] =>
	text.toLowerCase().match(WORD_PATTERN) ?? [];

export interface CommonSequence {
	answerPositions: number[];
	expectedPositions: number[];
}

function commonLengthTable(
	answerWords: readonly string[],
	expectedWords: readonly string[],
): number[][] {
	const table = Array.from({ length: answerWords.length + 1 }, () =>
		new Array<number>(expectedWords.length + 1).fill(0),
	);
	for (
		let answerIndex = 1;
		answerIndex <= answerWords.length;
		answerIndex += 1
	) {
		for (
			let expectedIndex = 1;
			expectedIndex <= expectedWords.length;
			expectedIndex += 1
		) {
			const isSameWord =
				answerWords[answerIndex - 1] === expectedWords[expectedIndex - 1];
			table[answerIndex][expectedIndex] = isSameWord
				? table[answerIndex - 1][expectedIndex - 1] + 1
				: Math.max(
						table[answerIndex - 1][expectedIndex],
						table[answerIndex][expectedIndex - 1],
					);
		}
	}
	return table;
}

export function longestCommonSequence(
	answerWords: readonly string[],
	expectedWords: readonly string[],
): CommonSequence {
	const table = commonLengthTable(answerWords, expectedWords);
	const answerPositions: number[] = [];
	const expectedPositions: number[] = [];
	let answerIndex = answerWords.length;
	let expectedIndex = expectedWords.length;
	while (answerIndex > 0 && expectedIndex > 0) {
		const isSameWord =
			answerWords[answerIndex - 1] === expectedWords[expectedIndex - 1];
		if (isSameWord) {
			answerPositions.unshift(answerIndex - 1);
			expectedPositions.unshift(expectedIndex - 1);
			answerIndex -= 1;
			expectedIndex -= 1;
		} else if (
			table[answerIndex - 1][expectedIndex] >=
			table[answerIndex][expectedIndex - 1]
		) {
			answerIndex -= 1;
		} else {
			expectedIndex -= 1;
		}
	}
	return { answerPositions, expectedPositions };
}

export interface RougeLScore {
	commonLength: number;
	precision: number;
	recall: number;
	f1: number;
}

export function rougeL(
	answer: string,
	expectedAnswer: string,
): RougeLScore | null {
	const expectedWords = wordTokensOf(expectedAnswer);
	if (expectedWords.length === 0) return null;
	const answerWords = wordTokensOf(answer);
	const commonLength = longestCommonSequence(answerWords, expectedWords)
		.answerPositions.length;
	if (commonLength === 0)
		return { commonLength, precision: 0, recall: 0, f1: 0 };
	const precision = commonLength / answerWords.length;
	const recall = commonLength / expectedWords.length;
	return {
		commonLength,
		precision,
		recall,
		f1: (2 * precision * recall) / (precision + recall),
	};
}

export type SampleCaseWinner = "first" | "second" | "even";
export type SampleCaseReason = "answer" | TieBreak | "even";

export interface SampleRun {
	correct: number;
	latencyMs: number;
}

export interface SampleCaseDecision {
	winner: SampleCaseWinner;
	reason: SampleCaseReason;
}

/** One case decided on its Correct score, then on latency, the default tie-break. */
export function decideSampleCase(
	first: SampleRun,
	second: SampleRun,
): SampleCaseDecision {
	const isQualityGap =
		Math.abs(first.correct - second.correct) >= QUALITY_MARGIN;
	if (isQualityGap)
		return {
			winner: first.correct > second.correct ? "first" : "second",
			reason: "answer",
		};
	const isEvenLatency =
		Math.abs(first.latencyMs - second.latencyMs) < EVEN_LATENCY_MS;
	if (isEvenLatency) return { winner: "even", reason: "even" };
	return {
		winner: first.latencyMs < second.latencyMs ? "first" : "second",
		reason: "latency",
	};
}

export interface SampleDuelRecord {
	wins: number;
	even: number;
	losses: number;
}

export const winRateOf = ({ wins, even, losses }: SampleDuelRecord) =>
	(wins + even * EVEN_CASE_SHARE) / (wins + even + losses);

export const SAMPLE_CLEAR_CASE = {
	first: { correct: 0.92, latencyMs: 3400 },
	second: { correct: 0.55, latencyMs: 2100 },
} as const satisfies Record<string, SampleRun>;

export const SAMPLE_CLOSE_CASE = {
	first: { correct: 0.81, latencyMs: 3400 },
	second: { correct: 0.76, latencyMs: 2100 },
} as const satisfies Record<string, SampleRun>;

export const SAMPLE_DUEL_RECORD: SampleDuelRecord = {
	wins: 11,
	even: 2,
	losses: 7,
};

/** Illustrative judge probabilities: no formula gives them, a model does. */
export const SAMPLE_JUDGE_PROBABILITIES = {
	correctness_probability: 0.86,
	answer_completeness: 0.62,
	context_faithfulness: 0.91,
	question_relevance: 0.95,
} as const;

export type JudgeCriterion = keyof typeof SAMPLE_JUDGE_PROBABILITIES;

export const SAMPLE_EXPECTED_RANKS: readonly number[] = rankedSourcesOf(
	SAMPLE_RANKED_SOURCES,
	SAMPLE_EXPECTED_SOURCES,
)
	.filter((source) => source.isExpected)
	.map((source) => source.rank);

export const SAMPLE_RETRIEVAL = {
	hitRate: hitRateAtK(SAMPLE_RANKED_SOURCES, SAMPLE_EXPECTED_SOURCES) ?? 0,
	precision: precisionAtK(SAMPLE_RANKED_SOURCES, SAMPLE_EXPECTED_SOURCES) ?? 0,
	recall: sourceRecall(SAMPLE_RANKED_SOURCES, SAMPLE_EXPECTED_SOURCES) ?? 0,
	reciprocalRank:
		reciprocalRank(SAMPLE_RANKED_SOURCES, SAMPLE_EXPECTED_SOURCES) ?? 0,
	normalizedGain:
		normalizedDiscountedCumulativeGain(
			SAMPLE_RANKED_SOURCES,
			SAMPLE_EXPECTED_SOURCES,
		) ?? 0,
};

export const SAMPLE_ROUGE: RougeLScore = rougeL(
	SAMPLE_ANSWER,
	SAMPLE_EXPECTED_ANSWER,
) ?? { commonLength: 0, precision: 0, recall: 0, f1: 0 };
