import { z } from "zod";

import {
	KNOWLEDGE_BASE_ORIGIN_FILTERS,
	KNOWLEDGE_BASE_STAGES,
} from "./knowledge-base-stages";
import type { PipelineStageId } from "./pipeline-stages";

export const KNOWLEDGE_BASE_DETAIL_TABS = [
	"indexes",
	"files",
	"details",
] as const;

export type KnowledgeBaseDetailTab =
	(typeof KNOWLEDGE_BASE_DETAIL_TABS)[number];

export const DEFAULT_KNOWLEDGE_BASE_DETAIL_TAB: KnowledgeBaseDetailTab =
	"indexes";

export const KNOWLEDGE_BASE_DETAIL_TAB_TITLES: Record<
	KnowledgeBaseDetailTab,
	string
> = {
	indexes: "Indexes",
	files: "Files",
	details: "Details",
};

export const isKnowledgeBaseDetailTab = (
	value: string,
): value is KnowledgeBaseDetailTab =>
	KNOWLEDGE_BASE_DETAIL_TABS.some((tab) => tab === value);

const TAB_OF_STAGE: Record<PipelineStageId, KnowledgeBaseDetailTab> = {
	sources: "files",
	okf: "files",
	chunks: "indexes",
	vectors: "indexes",
};

/** The tab that holds the fix for a problem in this pipeline stage. */
export const tabOfStage = (stage: PipelineStageId): KnowledgeBaseDetailTab =>
	TAB_OF_STAGE[stage];

/** The details screen keeps the filters of the list it came from, so Back returns to it. */
export const knowledgeBaseDetailsSearchSchema = z.object({
	status: z.enum(KNOWLEDGE_BASE_STAGES).optional().catch(undefined),
	origin: z.enum(KNOWLEDGE_BASE_ORIGIN_FILTERS).optional().catch(undefined),
	tab: z.enum(KNOWLEDGE_BASE_DETAIL_TABS).optional().catch(undefined),
});

export type KnowledgeBaseDetailsSearch = z.infer<
	typeof knowledgeBaseDetailsSearchSchema
>;

/**
 * A screen opened from the details screen sends `from: "details"`, and the done state of the
 * creation wizard sends `from: "created"`, so Back returns to the details screen of the knowledge base.
 */
export const indexBuildSearchSchema = z.object({
	knowledgeBaseId: z.string(),
	from: z.enum(["details", "created"]).optional().catch(undefined),
});

export type IndexBuildSearch = z.infer<typeof indexBuildSearchSchema>;
