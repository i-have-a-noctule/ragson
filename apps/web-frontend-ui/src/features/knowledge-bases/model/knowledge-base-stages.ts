import { z } from "zod";

import { indexesOf } from "./index-catalog";
import type {
	IndexCatalog,
	IndexInfo,
	KnowledgeBaseInfo,
} from "./knowledge-base-types";
import { type KnowledgeBaseState, knowledgeBaseState } from "./pipeline-stages";

export const KNOWLEDGE_BASE_STAGES = [
	"ready",
	"in_progress",
	"attention",
] as const;

export type KnowledgeBaseStage = (typeof KNOWLEDGE_BASE_STAGES)[number];

export const isKnowledgeBaseStage = (
	value: string,
): value is KnowledgeBaseStage =>
	KNOWLEDGE_BASE_STAGES.some((stage) => stage === value);

export const STAGE_TITLES: Record<KnowledgeBaseStage, string> = {
	ready: "Ready to search",
	in_progress: "In progress",
	attention: "Needs attention",
};

const STAGE_OF_STATE: Record<KnowledgeBaseState, KnowledgeBaseStage> = {
	ready: "ready",
	building: "in_progress",
	not_indexed: "in_progress",
	needs_attention: "attention",
};

export interface StagedKnowledgeBase {
	knowledgeBase: KnowledgeBaseInfo;
	indexes: IndexInfo[];
	state: KnowledgeBaseState;
}

export function stagedKnowledgeBases(
	knowledgeBases: readonly KnowledgeBaseInfo[],
	catalog: IndexCatalog,
): StagedKnowledgeBase[] {
	return knowledgeBases.map((knowledgeBase) => {
		const indexes = indexesOf(catalog, knowledgeBase.id);
		return {
			knowledgeBase,
			indexes,
			state: knowledgeBaseState(knowledgeBase, indexes),
		};
	});
}

export const stageOf = (staged: StagedKnowledgeBase): KnowledgeBaseStage =>
	STAGE_OF_STATE[staged.state];

export const countOfStage = (
	staged: readonly StagedKnowledgeBase[],
	stage: KnowledgeBaseStage,
) => staged.filter((item) => stageOf(item) === stage).length;

/** The rows the status filter keeps: every knowledge base when no status is chosen. */
export const filteredByStage = (
	staged: readonly StagedKnowledgeBase[],
	stage: KnowledgeBaseStage | undefined,
): StagedKnowledgeBase[] =>
	stage ? staged.filter((item) => stageOf(item) === stage) : [...staged];

export const knowledgeBasesSearchSchema = z.object({
	status: z.enum(KNOWLEDGE_BASE_STAGES).optional().catch(undefined),
	defaultIndex: z.string().optional().catch(undefined),
});

export type KnowledgeBasesSearch = z.infer<typeof knowledgeBasesSearchSchema>;
