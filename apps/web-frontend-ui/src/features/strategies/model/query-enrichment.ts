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
}

export const ENRICHMENT_COPY: Readonly<
	Record<EnrichmentTechnique, EnrichmentCopy>
> = {
	routing: {
		label: "Route",
		icon: Split,
		summary: "Search only the folders the question needs.",
	},
	rewriting: {
		label: "Rewrite",
		icon: PenLine,
		summary: "Turn the question into a clear search query.",
	},
	decomposition: {
		label: "Decompose",
		icon: ListTree,
		summary: "Search each part of a question on its own.",
	},
	expansion: {
		label: "Expand",
		icon: Tags,
		summary: "Add the related terms a document would use.",
	},
	hypothetical_answer: {
		label: "Hypothetical answer",
		icon: MessageSquareText,
		summary: "Search with a short answer the model writes.",
	},
};
