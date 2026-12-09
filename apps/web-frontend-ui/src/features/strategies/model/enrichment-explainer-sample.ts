// The examples of the query enrichment explainer (Linear CER-96), on folders like the ones of the
// Noctule Corp sample bundle. Every number is illustrative.

export interface FolderProbability {
	folder: string;
	probability: number;
}

export const ROUTING_SAMPLE = {
	question: "How long does the refund take after I cancel?",
	minimumProbability: 0.5,
	maximumFolders: 2,
	folders: [
		{ folder: "policies", probability: 0.91 },
		{ folder: "finance", probability: 0.62 },
		{ folder: "products", probability: 0.34 },
		{ folder: "sales", probability: 0.18 },
		{ folder: "research", probability: 0.05 },
	] satisfies FolderProbability[],
};

/** The folders a route keeps: at or above the minimum, likeliest first, up to the maximum. */
export function routedFolders(
	folders: readonly FolderProbability[],
	minimumProbability: number,
	maximumFolders: number,
): string[] {
	return folders
		.filter((entry) => entry.probability >= minimumProbability)
		.sort((first, second) => second.probability - first.probability)
		.slice(0, maximumFolders)
		.map((entry) => entry.folder);
}

export const REWRITING_SAMPLE = {
	question: "Can I get anything back if I stop early?",
	rewrite: "Refund eligibility for early subscription cancellation",
};

export const DECOMPOSITION_SAMPLE = {
	question: "Who approves travel and how fast are expenses refunded?",
	subQuestions: [
		{
			text: "Who approves business travel requests?",
			passages: ["Travel policy", "Approval matrix", "Manager guide"],
		},
		{
			text: "How long does an expense refund take?",
			passages: ["Expense refunds", "Finance FAQ", "Travel policy"],
		},
	],
	fused: [
		"Travel policy",
		"Expense refunds",
		"Approval matrix",
		"Finance FAQ",
		"Manager guide",
	],
};

export const EXPANSION_SAMPLE = {
	query: "parental leave",
	terms: ["maternity leave", "paternity leave", "family leave"],
	passages: ["Maternity leave policy", "Family leave form", "Leave overview"],
};

export const expandedQueryOf = (query: string, terms: readonly string[]) =>
	[query, ...terms].join(" ");

export interface MapPoint {
	label: string;
	x: number;
	y: number;
}

export const HYPOTHETICAL_ANSWER_SAMPLE = {
	question: "How many vacation days carry over?",
	answer:
		"Unused vacation days carry over to the next year, up to the limit the leave policy sets.",
	passage: { label: "Carryover rules", x: 420, y: 150 },
	questionPoint: { label: "Question", x: 180, y: 320 },
	answerPoint: { label: "Hypothetical answer", x: 450, y: 180 },
	others: [
		{ label: "Holiday calendar", x: 250, y: 200 },
		{ label: "Sabbatical", x: 120, y: 140 },
		{ label: "Benefits", x: 340, y: 330 },
	] satisfies MapPoint[],
};

export const distanceBetween = (from: MapPoint, to: MapPoint) =>
	Math.hypot(from.x - to.x, from.y - to.y);
