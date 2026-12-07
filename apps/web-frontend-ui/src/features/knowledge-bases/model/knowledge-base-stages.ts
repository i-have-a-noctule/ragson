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

export type KnowledgeBasesByStage = Record<
	KnowledgeBaseStage,
	StagedKnowledgeBase[]
>;

export function knowledgeBasesByStage(
	knowledgeBases: readonly KnowledgeBaseInfo[],
	catalog: IndexCatalog,
): KnowledgeBasesByStage {
	const groups: KnowledgeBasesByStage = {
		ready: [],
		in_progress: [],
		attention: [],
	};
	for (const knowledgeBase of knowledgeBases) {
		const indexes = indexesOf(catalog, knowledgeBase.id);
		const state = knowledgeBaseState(knowledgeBase, indexes);
		groups[STAGE_OF_STATE[state]].push({ knowledgeBase, indexes, state });
	}
	return groups;
}

/** The tab a visit opens on when the link names none: the first stage that has a knowledge base. */
export const openingStage = (
	groups: KnowledgeBasesByStage,
): KnowledgeBaseStage =>
	KNOWLEDGE_BASE_STAGES.find((stage) => groups[stage].length > 0) ?? "ready";

export const knowledgeBasesSearchSchema = z.object({
	stage: z.enum(KNOWLEDGE_BASE_STAGES).optional().catch(undefined),
	defaultIndex: z.string().optional().catch(undefined),
});

export type KnowledgeBasesSearch = z.infer<typeof knowledgeBasesSearchSchema>;

/** The details screen keeps the stage tab it came from, so Back returns to it. */
export const knowledgeBaseDetailsSearchSchema = knowledgeBasesSearchSchema.pick(
	{ stage: true },
);

export type KnowledgeBaseDetailsSearch = z.infer<
	typeof knowledgeBaseDetailsSearchSchema
>;
