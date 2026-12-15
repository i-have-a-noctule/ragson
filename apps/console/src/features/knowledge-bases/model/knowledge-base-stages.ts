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

export const KNOWLEDGE_BASE_ORIGIN_FILTERS = ["benchmarks", "yours"] as const;

export type KnowledgeBaseOriginFilter =
	(typeof KNOWLEDGE_BASE_ORIGIN_FILTERS)[number];

export const isKnowledgeBaseOriginFilter = (
	value: string,
): value is KnowledgeBaseOriginFilter =>
	KNOWLEDGE_BASE_ORIGIN_FILTERS.some((origin) => origin === value);

export const ORIGIN_FILTER_TITLES: Record<KnowledgeBaseOriginFilter, string> = {
	benchmarks: "Official benchmarks",
	yours: "Your own",
};

export const isBenchmark = (knowledgeBase: Pick<KnowledgeBaseInfo, "origin">) =>
	knowledgeBase.origin === "benchmark";

/** Your own knowledge bases are the ones you uploaded or imported, never one that ships with Ragson. */
export const isOwnKnowledgeBase = (
	knowledgeBase: Pick<KnowledgeBaseInfo, "origin">,
) => knowledgeBase.origin === "uploaded" || knowledgeBase.origin === "imported";

const MATCHES_ORIGIN_FILTER: Record<
	KnowledgeBaseOriginFilter,
	(knowledgeBase: KnowledgeBaseInfo) => boolean
> = {
	benchmarks: isBenchmark,
	yours: isOwnKnowledgeBase,
};

export const countOfOrigin = (
	staged: readonly StagedKnowledgeBase[],
	origin: KnowledgeBaseOriginFilter,
) =>
	staged.filter((item) => MATCHES_ORIGIN_FILTER[origin](item.knowledgeBase))
		.length;

/** The rows the origin filter keeps: every knowledge base when no origin is chosen. */
export const filteredByOrigin = (
	staged: readonly StagedKnowledgeBase[],
	origin: KnowledgeBaseOriginFilter | undefined,
): StagedKnowledgeBase[] =>
	origin
		? staged.filter((item) => MATCHES_ORIGIN_FILTER[origin](item.knowledgeBase))
		: [...staged];

export const knowledgeBasesSearchSchema = z.object({
	status: z.enum(KNOWLEDGE_BASE_STAGES).optional().catch(undefined),
	origin: z.enum(KNOWLEDGE_BASE_ORIGIN_FILTERS).optional().catch(undefined),
	defaultIndex: z.string().optional().catch(undefined),
});

export type KnowledgeBasesSearch = z.infer<typeof knowledgeBasesSearchSchema>;
