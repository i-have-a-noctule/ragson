import type { QueryType } from "./testset-types";

interface QueryTypeDescription {
	label: string;
	tests: string;
}

export const QUERY_TYPES: Record<QueryType, QueryTypeDescription> = {
	single_hop_fact: {
		label: "Single fact",
		tests:
			"One fact from one concept, the baseline every architecture should pass.",
	},
	exact_term: {
		label: "Exact term",
		tests:
			"Codes, names or numbers copied from the text, where keyword search wins.",
	},
	paraphrase: {
		label: "Paraphrase",
		tests: "The same fact in other words, where dense retrieval wins.",
	},
	multi_hop: {
		label: "Multi-hop",
		tests:
			"Needs two linked concepts, for graph, Just grep and query decomposition.",
	},
	comparative: {
		label: "Comparison",
		tests:
			"Compares two concepts in one folder, for query decomposition and reranking.",
	},
	abstract: {
		label: "Summary",
		tests: "Answered by a whole concept, which separates chunk sizes.",
	},
	trust_trap: {
		label: "Trust trap",
		tests: "An outdated or unverified concept conflicts with a current one.",
	},
	image: {
		label: "Image",
		tests:
			"A fact that only an image or a scanned page shows, where a parser with OCR wins.",
	},
	unanswerable: {
		label: "Not covered",
		tests:
			"A nearby topic the knowledge base does not cover, so the answer should refuse.",
	},
};

const isQueryType = (category: string): category is QueryType =>
	Object.hasOwn(QUERY_TYPES, category);

export const categoryLabel = (category: string) =>
	isQueryType(category) ? QUERY_TYPES[category].label : category;

/** What a category of generated questions tests; null for a category that the user named. */
export const categoryHint = (category: string) =>
	isQueryType(category) ? QUERY_TYPES[category].tests : null;
