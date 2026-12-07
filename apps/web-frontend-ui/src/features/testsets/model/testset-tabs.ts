import { z } from "zod";

import { primaryKnowledgeBaseId } from "./testset-knowledge-bases";
import type { TestsetSource, TestsetSummary } from "./testset-types";

export const TESTSET_TABS = ["all", "generated", "user", "seed"] as const;

export type TestsetTab = (typeof TESTSET_TABS)[number];

export const isTestsetTab = (value: string): value is TestsetTab =>
	TESTSET_TABS.some((tab) => tab === value);

export const TESTSET_TAB_TITLES: Record<TestsetTab, string> = {
	all: "All testsets",
	generated: "Made by AI agent",
	user: "Written by you",
	seed: "Built in",
};

export const testsetsOfTab = (
	testsets: readonly TestsetSummary[],
	tab: TestsetTab,
): TestsetSummary[] =>
	testsets.filter((testset) => tab === "all" || testset.source === tab);

export const countOfSource = (
	testsets: readonly TestsetSummary[],
	source: TestsetSource,
) => testsets.filter((testset) => testset.source === source).length;

export interface KnowledgeBaseLink {
	knowledgeBaseId: string | null;
	isListed: boolean;
	otherCount: number;
}

/** The knowledge base a testset row shows: its first link, and whether this server still has it. */
export function knowledgeBaseLinkOf(
	testset: Pick<TestsetSummary, "knowledge_base_ids">,
	listedKnowledgeBaseIds: readonly string[],
): KnowledgeBaseLink {
	const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	return {
		knowledgeBaseId,
		isListed:
			knowledgeBaseId !== null &&
			listedKnowledgeBaseIds.includes(knowledgeBaseId),
		otherCount: Math.max(0, testset.knowledge_base_ids.length - 1),
	};
}

export const knowledgeBasesWithoutTestset = (
	knowledgeBaseIds: readonly string[],
	testsets: readonly TestsetSummary[],
): string[] =>
	knowledgeBaseIds.filter(
		(knowledgeBaseId) =>
			!testsets.some((testset) =>
				testset.knowledge_base_ids.includes(knowledgeBaseId),
			),
	);

export const testsetsSearchSchema = z.object({
	source: z.enum(TESTSET_TABS).optional().catch(undefined),
	knowledgeBaseFor: z.string().optional().catch(undefined),
});

export type TestsetsSearch = z.infer<typeof testsetsSearchSchema>;
