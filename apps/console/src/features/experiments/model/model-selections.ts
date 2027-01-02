import type { ProviderSelection } from "@/features/providers";
import {
	type ContenderDraft,
	reranksWithDecisionModel,
} from "./contender-draft";
import { usesEnrichmentModel } from "./query-enrichment-draft";

type Selection = ProviderSelection | null;

export interface SharedSelections {
	language: Selection;
	enrichment: Selection;
	embedding: Selection;
	routing: Selection;
	rerankDecision: Selection;
}

/** The models that the calls of a contender run on: its own pick, else the shared one. */
export const modelSelectionsOf = (
	contender: ContenderDraft,
	shared: SharedSelections,
): Selection[] => [
	contender.languageModel ?? shared.language,
	// An architecture with no index embeds too, for the context similarity of its answers.
	contender.embeddingModel ?? shared.embedding,
	usesEnrichmentModel(contender.enrichment)
		? (contender.enrichmentModel ?? shared.enrichment)
		: null,
	contender.enrichment.routing !== undefined
		? (contender.routingModel ?? shared.routing)
		: null,
	reranksWithDecisionModel(contender)
		? (contender.rerankDecisionModel ?? shared.rerankDecision)
		: null,
];
