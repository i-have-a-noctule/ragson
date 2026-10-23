import type { DatasetSummary } from "./dataset-types";

export const NO_KNOWLEDGE_BASE_LABEL = "No knowledge base";

export const datasetsForKnowledgeBase = (
	datasets: readonly DatasetSummary[],
	knowledgeBaseId: string,
) =>
	datasets.filter((dataset) =>
		dataset.knowledge_base_ids.includes(knowledgeBaseId),
	);

export const primaryKnowledgeBaseId = (knowledgeBaseIds: readonly string[]) =>
	knowledgeBaseIds[0] ?? null;

export function knowledgeBaseLabel(
	knowledgeBaseIds: readonly string[],
): string {
	const [primary, ...others] = knowledgeBaseIds;
	if (primary === undefined) return NO_KNOWLEDGE_BASE_LABEL;
	return others.length > 0 ? `${primary} +${others.length}` : primary;
}
