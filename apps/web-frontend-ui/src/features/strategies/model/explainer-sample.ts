// One question against the Noctule Corp sample knowledge base, shared by every architecture's
// explainer so learners can compare them. Paths and texts come from data/knowledge_bases/noctule_corp;
// scores and rankings are illustrative.

export const SAMPLE_QUESTION =
	"How many unused vacation days can carry over, and by when must they be used?";

export type PassageId =
	| "carryover"
	| "policy2024"
	| "entitlement"
	| "fiscalCalendar"
	| "benefits"
	| "sabbatical"
	| "valenciaHolidays"
	| "supportHours"
	| "parentalLeave";

export interface SamplePassage {
	label: string;
	shortLabel: string;
	path: string;
	text: string;
	status: "stable" | "deprecated";
}

export const SAMPLE_PASSAGES: Record<PassageId, SamplePassage> = {
	carryover: {
		label: "PTO policy · Carryover",
		shortLabel: "PTO carryover",
		path: "policies/paid-time-off-policy.md",
		text: "Up to 5 unused vacation days can carry over to the next fiscal year. They must be used by 31 March.",
		status: "stable",
	},
	policy2024: {
		label: "PTO policy 2024",
		shortLabel: "PTO 2024",
		path: "policies/paid-time-off-policy-2024.md",
		text: "Up to 10 unused days could carry over to the next fiscal year, with no deadline.",
		status: "deprecated",
	},
	entitlement: {
		label: "PTO policy · Entitlement",
		shortLabel: "PTO entitlement",
		path: "policies/paid-time-off-policy.md",
		text: "26 vacation days per fiscal year for a full-time employee, plus 2 personal days.",
		status: "stable",
	},
	fiscalCalendar: {
		label: "Fiscal calendar",
		shortLabel: "Fiscal calendar",
		path: "company/fiscal-and-company-calendar.md",
		text: "Fiscal year: 1 April to 31 March.",
		status: "stable",
	},
	benefits: {
		label: "Benefits overview",
		shortLabel: "Benefits",
		path: "people/benefits-overview.md",
		text: "Learning budget: €1,200 per calendar year. Unused budget does not carry over.",
		status: "stable",
	},
	sabbatical: {
		label: "Sabbatical policy",
		shortLabel: "Sabbatical",
		path: "people/sabbatical-policy.md",
		text: "An unpaid sabbatical of up to 4 weeks after 4 years of continuous service.",
		status: "stable",
	},
	valenciaHolidays: {
		label: "Valencia holidays",
		shortLabel: "Valencia holidays",
		path: "policies/holidays-valencia-es.md",
		text: "Los festivos no se descuentan de las vacaciones.",
		status: "stable",
	},
	supportHours: {
		label: "Support hours",
		shortLabel: "Support hours",
		path: "customers/support-hours-holidays.md",
		text: "Support exceptions around public holidays.",
		status: "stable",
	},
	parentalLeave: {
		label: "Parental leave",
		shortLabel: "Parental leave",
		path: "policies/parental-leave-policy.md",
		text: "",
		status: "stable",
	},
};

export interface ScoredPassage {
	id: PassageId;
	score: number;
}

export const VECTOR_RANKING: ScoredPassage[] = [
	{ id: "policy2024", score: 0.86 },
	{ id: "carryover", score: 0.84 },
	{ id: "entitlement", score: 0.79 },
	{ id: "benefits", score: 0.71 },
	{ id: "valenciaHolidays", score: 0.66 },
	{ id: "sabbatical", score: 0.61 },
	{ id: "fiscalCalendar", score: 0.58 },
	{ id: "supportHours", score: 0.52 },
];

export const BM25_RANKING: PassageId[] = [
	"carryover",
	"benefits",
	"policy2024",
	"entitlement",
	"valenciaHolidays",
	"sabbatical",
	"fiscalCalendar",
	"supportHours",
];

// Mirrors DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT in rag_sdk/retrieval/schemas.py.
export const RANK_FUSION_SMOOTHING_CONSTANT = 60;

export interface FusedPassage {
	id: PassageId;
	score: number;
	ranks: number[];
}

// Reciprocal rank fusion: each list adds 1 / (k + rank) for every passage it contains.
export function reciprocalRankFusion(lists: PassageId[][]): FusedPassage[] {
	const fused = new Map<PassageId, FusedPassage>();
	lists.forEach((list, listIndex) => {
		list.forEach((id, index) => {
			const entry = fused.get(id) ?? {
				id,
				score: 0,
				ranks: lists.map(() => 0),
			};
			entry.score += 1 / (RANK_FUSION_SMOOTHING_CONSTANT + index + 1);
			entry.ranks[listIndex] = index + 1;
			fused.set(id, entry);
		});
	});
	return [...fused.values()].sort((a, b) => b.score - a.score);
}

export const HYBRID_RANKING = reciprocalRankFusion([
	VECTOR_RANKING.map((passage) => passage.id),
	BM25_RANKING,
]);

export const RERANK_SCORES: ScoredPassage[] = [
	{ id: "carryover", score: 10 },
	{ id: "fiscalCalendar", score: 9 },
	{ id: "entitlement", score: 7 },
	{ id: "policy2024", score: 5 },
	{ id: "benefits", score: 4 },
	{ id: "valenciaHolidays", score: 2 },
	{ id: "sabbatical", score: 1 },
	{ id: "supportHours", score: 1 },
];

export interface JudgeVerdict {
	score: number;
	staleness: string;
	verdict: "relevant" | "irrelevant";
	reason: string;
}

export const JUDGE_VERDICTS: Partial<Record<PassageId, JudgeVerdict>> = {
	carryover: {
		score: 9,
		staleness: "fresh",
		verdict: "relevant",
		reason: "States the carryover limit and the deadline.",
	},
	policy2024: {
		score: 2,
		staleness: "stale, 30 Jun 2026",
		verdict: "irrelevant",
		reason: "Deprecated, superseded on 1 April 2025.",
	},
	benefits: {
		score: 1,
		staleness: "fresh",
		verdict: "irrelevant",
		reason: "About the learning budget, not vacation.",
	},
	entitlement: {
		score: 6,
		staleness: "fresh",
		verdict: "relevant",
		reason: "Vacation entitlement, useful context.",
	},
	valenciaHolidays: {
		score: 1,
		staleness: "fresh",
		verdict: "irrelevant",
		reason: "Public holidays, not carryover.",
	},
	sabbatical: {
		score: 0,
		staleness: "fresh",
		verdict: "irrelevant",
		reason: "Sabbatical leave, unrelated.",
	},
	fiscalCalendar: {
		score: 7,
		staleness: "fresh",
		verdict: "relevant",
		reason: "Fiscal year ends 31 March: the deadline.",
	},
	supportHours: {
		score: 0,
		staleness: "fresh",
		verdict: "irrelevant",
		reason: "Customer support hours.",
	},
};

export const QUERY_VARIANTS = [
	SAMPLE_QUESTION,
	"vacation carryover limit into the next fiscal year",
	"deadline for using carried-over vacation days",
	"how many leave days roll over each year",
	"when do unused vacation days expire",
];

export const VARIANT_RANKINGS: PassageId[][] = [
	["policy2024", "carryover", "entitlement", "benefits"],
	["carryover", "policy2024", "fiscalCalendar", "entitlement"],
	["carryover", "fiscalCalendar", "policy2024", "valenciaHolidays"],
	["policy2024", "carryover", "entitlement", "sabbatical"],
	["carryover", "fiscalCalendar", "policy2024", "benefits"],
];

export const MULTI_QUERY_RANKING = reciprocalRankFusion(VARIANT_RANKINGS);

export const SAMPLE_ANSWERS = {
	withDeprecated:
		"Up to 5 unused vacation days can carry over to the next fiscal year, and they must be used by 31 March [policies/paid-time-off-policy.md]. The older 10-day limit comes from the deprecated 2024 policy [policies/paid-time-off-policy-2024.md].",
	withCalendar:
		"Up to 5 unused vacation days can carry over to the next fiscal year, and they must be used by 31 March [policies/paid-time-off-policy.md], the last day of the fiscal year [company/fiscal-and-company-calendar.md].",
	agentic:
		"Up to 5 unused vacation days carry over, and they must be used by 31 March [policies/paid-time-off-policy.md], when the fiscal year ends [company/fiscal-and-company-calendar.md]. The 2024 rule of 10 days no longer applies [policies/paid-time-off-policy-2024.md].",
};
