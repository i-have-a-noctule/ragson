import { z } from "zod";

import { primaryKnowledgeBaseId } from "./dataset-knowledge-bases";
import type { DatasetSource, DatasetSummary } from "./dataset-types";

export const DATASET_TABS = ["all", "generated", "user", "seed"] as const;

export type DatasetTab = (typeof DATASET_TABS)[number];

export const isDatasetTab = (value: string): value is DatasetTab =>
	DATASET_TABS.some((tab) => tab === value);

export const DATASET_TAB_TITLES: Record<DatasetTab, string> = {
	all: "All datasets",
	generated: "Made by AI agent",
	user: "Written by you",
	seed: "Built in",
};

export const datasetsOfTab = (
	datasets: readonly DatasetSummary[],
	tab: DatasetTab,
): DatasetSummary[] =>
	datasets.filter((dataset) => tab === "all" || dataset.source === tab);

export const countOfSource = (
	datasets: readonly DatasetSummary[],
	source: DatasetSource,
) => datasets.filter((dataset) => dataset.source === source).length;

export interface KnowledgeBaseLink {
	knowledgeBaseId: string | null;
	isListed: boolean;
	otherCount: number;
}

/** The knowledge base a dataset row shows: its first link, and whether this server still has it. */
export function knowledgeBaseLinkOf(
	dataset: Pick<DatasetSummary, "knowledge_base_ids">,
	listedKnowledgeBaseIds: readonly string[],
): KnowledgeBaseLink {
	const knowledgeBaseId = primaryKnowledgeBaseId(dataset.knowledge_base_ids);
	return {
		knowledgeBaseId,
		isListed:
			knowledgeBaseId !== null &&
			listedKnowledgeBaseIds.includes(knowledgeBaseId),
		otherCount: Math.max(0, dataset.knowledge_base_ids.length - 1),
	};
}

export const knowledgeBasesWithoutDataset = (
	knowledgeBaseIds: readonly string[],
	datasets: readonly DatasetSummary[],
): string[] =>
	knowledgeBaseIds.filter(
		(knowledgeBaseId) =>
			!datasets.some((dataset) =>
				dataset.knowledge_base_ids.includes(knowledgeBaseId),
			),
	);

export const datasetsSearchSchema = z.object({
	source: z.enum(DATASET_TABS).optional().catch(undefined),
	knowledgeBaseFor: z.string().optional().catch(undefined),
});

export type DatasetsSearch = z.infer<typeof datasetsSearchSchema>;
