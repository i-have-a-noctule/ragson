import { z } from "zod";
import type { components } from "@/shared/api/schema.gen";
import { formatInt } from "@/shared/lib/format";
import type { IndexInfo } from "./knowledge-base-types";

type Schemas = components["schemas"];
export type EntityGraphInfo = Schemas["EntityGraphInfo"];
export type EntityGraphSummary = Schemas["EntityGraphSummary"];
export type EntityGraphStatus = Schemas["EntityGraphStatus"];
export type EntityGraphExtractor = Schemas["EntityGraphExtractor"];

/** One index: the same id can exist for two embedding models and in two vector stores. */
export const entityGraphSearchSchema = z.object({
	knowledgeBaseId: z.string(),
	indexId: z.string(),
	embeddingModel: z.string().optional().catch(undefined),
	vectorStoreConnectionId: z.string().optional().catch(undefined),
});

export type EntityGraphSearch = z.infer<typeof entityGraphSearchSchema>;

export const entityGraphSearchOf = (
	index: Pick<
		IndexInfo,
		| "knowledge_base_id"
		| "index_id"
		| "embedding_model"
		| "vector_store_connection_id"
	>,
): EntityGraphSearch => ({
	knowledgeBaseId: index.knowledge_base_id,
	indexId: index.index_id,
	embeddingModel: index.embedding_model ?? undefined,
	vectorStoreConnectionId: index.vector_store_connection_id,
});

export const ENTITY_GRAPH_STATUS_LABELS: Record<EntityGraphStatus, string> = {
	not_built: "Not built",
	extracting: "Not complete",
	building: "Building",
	ready: "Ready",
	out_of_date: "Out of date",
	failed: "Failed",
};

export type EntityGraphAction = "add" | "continue" | "update";

const ACTION_OF_STATUS: Record<EntityGraphStatus, EntityGraphAction | null> = {
	not_built: "add",
	extracting: "continue",
	failed: "continue",
	out_of_date: "update",
	building: null,
	ready: null,
};

export const ENTITY_GRAPH_ACTION_LABELS: Record<EntityGraphAction, string> = {
	add: "Add entity graph",
	continue: "Continue entity graph",
	update: "Update entity graph",
};

/** What the user can do now with the graph of an index; null while it builds or is ready. */
export const entityGraphAction = (
	graph: Pick<EntityGraphSummary, "status">,
): EntityGraphAction | null => ACTION_OF_STATUS[graph.status];

export const describeEntityGraphSize = (
	graph: Pick<EntityGraphSummary, "entities" | "facts">,
) => `${formatInt(graph.entities)} names · ${formatInt(graph.facts)} facts`;

export const chunksToExtract = (
	graph: Pick<EntityGraphInfo, "chunks_total" | "chunks_extracted">,
) => graph.chunks_total - graph.chunks_extracted;

/** The paid calls of the API model, before the click that starts them. */
export const describeExtractionCalls = (
	graph: Pick<EntityGraphInfo, "model_calls">,
): string =>
	graph.model_calls === 0
		? "No paid model calls: every chunk has its facts."
		: `Up to ${formatInt(graph.model_calls)} paid model calls, two for each chunk. A chunk that has its facts is free.`;

// The server saves the facts of any agent under this name (AGENT_EXTRACTOR).
const AGENT_EXTRACTOR = "agent";

/** Who found the facts: "your coding agent and gpt-5-mini". */
export const describeExtractors = (extractors: readonly string[]): string =>
	extractors
		.map((extractor) =>
			extractor === AGENT_EXTRACTOR ? "your coding agent" : extractor,
		)
		.join(" and ");

/** Why Build can not start; null when it can. */
export function entityGraphBuildProblem(
	extractor: EntityGraphExtractor,
	graph: Pick<EntityGraphInfo, "chunks_total" | "chunks_extracted">,
	{
		hasGraphStore,
		extractionModel,
	}: { hasGraphStore: boolean; extractionModel: string | null },
): string | null {
	if (!hasGraphStore) return "Connect a graph store first";
	const missing = chunksToExtract(graph);
	if (extractor === "agent")
		return missing > 0
			? `${formatInt(missing)} ${missing === 1 ? "chunk has" : "chunks have"} no facts yet`
			: null;
	return missing > 0 && extractionModel === null
		? "Choose an entity extraction LLM in Models"
		: null;
}
