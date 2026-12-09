import {
	ListTree,
	type LucideIcon,
	MessageSquareText,
	PenLine,
	Split,
	Tags,
} from "lucide-react";
import type { components } from "@/shared/api/schema.gen";

export type EnrichmentTechnique = components["schemas"]["EnrichmentTechnique"];
export type EnrichmentTechniqueCatalog =
	components["schemas"]["EnrichmentTechniqueCatalog"];
export type QueryEnrichmentConfig =
	components["schemas"]["QueryEnrichmentConfig"];
export type EnrichmentSummary = components["schemas"]["EnrichmentSummary"];
export type EnrichmentStep = components["schemas"]["EnrichmentStep"];

// The backend's ENRICHMENT_ORDER (rag_sdk/query_enrichment/schemas.py): each technique reads the
// plan of the one before, so the order is part of what a contender measures.
export const ENRICHMENT_ORDER: readonly EnrichmentTechnique[] = [
	"routing",
	"rewriting",
	"decomposition",
	"expansion",
	"hypothetical_answer",
];

export interface EnrichmentCopy {
	label: string;
	icon: LucideIcon;
	summary: string;
	goodFor: readonly string[];
	watchOutFor: readonly string[];
}

export const ENRICHMENT_COPY: Readonly<
	Record<EnrichmentTechnique, EnrichmentCopy>
> = {
	routing: {
		label: "Route",
		icon: Split,
		summary: "Search only the folders the question needs.",
		goodFor: [
			"Large knowledge bases with clear top-level folders",
			"Questions that belong to one area, such as policies or finance",
		],
		watchOutFor: [
			"A wrong folder hides the answer; an empty route searches everything",
			"One decision call per folder on every question",
		],
	},
	rewriting: {
		label: "Rewrite",
		icon: PenLine,
		summary: "Turn the question into a clear search query.",
		goodFor: [
			"Chatty or vague questions",
			"Users who do not know the words the documents use",
		],
		watchOutFor: [
			"A rewrite can drop a detail the question needed",
			"One model call before every search",
		],
	},
	decomposition: {
		label: "Decompose",
		icon: ListTree,
		summary: "Search each part of a question on its own.",
		goodFor: [
			"Questions that ask two or more things at once",
			"Answers spread over several documents",
		],
		watchOutFor: [
			"Each sub-question adds a search",
			"A simple question gains nothing",
		],
	},
	expansion: {
		label: "Expand",
		icon: Tags,
		summary: "Add the related terms a document would use.",
		goodFor: [
			"Short keyword questions",
			"BM25 and hybrid search, which match exact words",
		],
		watchOutFor: [
			"Broad terms pull in passages about nearby topics",
			"One model call before every search",
		],
	},
	hypothetical_answer: {
		label: "Hypothetical answer",
		icon: MessageSquareText,
		summary: "Search with a short answer the model writes.",
		goodFor: [
			"Vector search, where an answer reads like the documents",
			"Questions worded very differently from the documents",
		],
		watchOutFor: [
			"An invented detail in the answer steers the search",
			"Less useful for exact codes and names",
		],
	},
};
