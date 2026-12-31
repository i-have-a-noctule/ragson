import {
	citedPaths,
	figuresOf,
	meanOf,
	overlapOf,
	sentenceSupport,
	stripCitations,
	tokenRecall,
	unsupportedFigures,
} from "./answer-check-formulas";

// One question on the Acme Corp handbook that ships in examples/. The passages are copied from its
// files; the answers are written so each one shows a different score.

export interface SamplePassage {
	path: string;
	title: string;
	text: string;
	/** Cosine similarity with the question: sample values, the embedding model is not run here. */
	similarity: number;
}

const ENTITLEMENT: SamplePassage = {
	path: "policies/paid-time-off-policy.md",
	title: "Entitlement",
	text: "26 vacation days per fiscal year for a full-time employee who completed their first year. 2 personal days per fiscal year, usable for any reason without explanation.",
	similarity: 0.82,
};
const CARRYOVER: SamplePassage = {
	path: "policies/paid-time-off-policy.md",
	title: "Carryover",
	text: "Up to 5 unused vacation days can carry over to the next fiscal year. They must be used by 31 March. Days beyond 5 are lost. Personal days never carry over.",
	similarity: 0.79,
};
const SABBATICAL: SamplePassage = {
	path: "people/sabbatical-policy.md",
	title: "Sabbatical policy",
	text: "Sabbaticals are separate from vacation. Employees with 4 years of continuous service may take an unpaid sabbatical of up to 4 weeks.",
	similarity: 0.58,
};
const REPLACED_POLICY: SamplePassage = {
	path: "policies/paid-time-off-policy-2024.md",
	title: "Paid time off policy (2024)",
	text: "22 vacation days per fiscal year. No personal days. Up to 10 unused days could carry over to the next fiscal year, with no deadline.",
	similarity: 0.8,
};
const CURRENT_POLICY = [ENTITLEMENT, CARRYOVER, SABBATICAL];

export const QUESTION =
	"How many vacation days do I get, and what happens to the days I do not use?";
export const EXPECTED =
	"26 vacation days per fiscal year. Up to 5 unused days carry over, and they must be used by 31 March.";

export type SampleContender = "simple" | "hybrid" | "rerank" | "just_grep";

export interface SampleAnswer {
	contenderId: SampleContender;
	name: string;
	answer: string;
	passages: readonly SamplePassage[];
	/** The spans the detector model flags: a sample, because the model does not run in a browser. */
	flagged: readonly string[];
}

const ANSWERS_BY_CONTENDER: Record<SampleContender, SampleAnswer> = {
	simple: {
		contenderId: "simple",
		name: "● Simple",
		answer:
			"You get 22 vacation days per fiscal year. [policies/paid-time-off-policy-2024.md] Up to 10 unused days carry over, with no deadline. [policies/paid-time-off-policy-2024.md]",
		passages: [REPLACED_POLICY, SABBATICAL],
		flagged: [],
	},
	hybrid: {
		contenderId: "hybrid",
		name: "▲ Hybrid BM25",
		answer:
			"You get 26 vacation days per fiscal year. [policies/paid-time-off-policy.md] Unused days are paid out with the December payroll of 2026. [finance/payroll-calendar.md]",
		passages: [ENTITLEMENT, REPLACED_POLICY, SABBATICAL],
		flagged: ["are paid out with the December payroll of 2026"],
	},
	rerank: {
		contenderId: "rerank",
		name: "■ Hybrid + rerank",
		answer:
			"You get 26 vacation days per fiscal year. [policies/paid-time-off-policy.md] Up to 5 unused days carry over, and they must be used by 31 March. [policies/paid-time-off-policy.md]",
		passages: CURRENT_POLICY,
		flagged: [],
	},
	just_grep: {
		contenderId: "just_grep",
		name: "◆ Just grep",
		answer:
			"You get 26 vacation days per fiscal year. [policies/paid-time-off-policy.md] You can move at most 5 of them to the following year, before 31 March. [policies/paid-time-off-policy.md]",
		passages: CURRENT_POLICY,
		flagged: [],
	},
};

export const answerOf = (contenderId: SampleContender) =>
	ANSWERS_BY_CONTENDER[contenderId];

export const otherAnswersOf = (contenderId: SampleContender) =>
	Object.values(ANSWERS_BY_CONTENDER).filter(
		(entry) => entry.contenderId !== contenderId,
	);

/** Every score of one sample answer that needs no model, beside the flagged spans of the sample. */
export function sampleScores(contenderId: SampleContender) {
	const { answer, passages, flagged } = answerOf(contenderId);
	const passageTexts = passages.map((passage) => passage.text);
	const prose = stripCitations(answer).replace(/\s+/g, " ").trim();
	const retrievedPaths = new Set(passages.map((passage) => passage.path));
	const cited = citedPaths(answer);
	const flaggedCharacters = flagged.reduce((sum, span) => sum + span.length, 0);
	const ownFigures = figuresOf(answer);
	const pairs = otherAnswersOf(contenderId).map((other) => {
		const figures = figuresOf(other.answer);
		return { name: other.name, figures, ...overlapOf(ownFigures, figures) };
	});
	return {
		prose,
		recall: tokenRecall(answer, EXPECTED),
		support: sentenceSupport(answer, passageTexts),
		figures: unsupportedFigures(answer, QUESTION, passageTexts),
		cited,
		outside: cited.filter((path) => !retrievedPaths.has(path)),
		flaggedCharacters,
		hallucinated: flaggedCharacters / prose.length,
		ownFigures: [...ownFigures],
		pairs,
		agreement: meanOf(
			pairs.flatMap(({ value }) => (value === null ? [] : [value])),
		),
	};
}

/** The answer times of twenty example questions, in seconds. */
export const SAMPLE_ANSWER_SECONDS: readonly number[] = [
	1.15, 1.21, 1.24, 1.26, 1.32, 1.33, 1.33, 1.43, 1.46, 1.49, 1.5, 1.51, 1.63,
	1.63, 1.67, 1.67, 1.73, 1.76, 2.89, 3.24,
];
