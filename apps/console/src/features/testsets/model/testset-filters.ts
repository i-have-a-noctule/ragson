import { z } from "zod";

import { primaryKnowledgeBaseId } from "./testset-knowledge-bases";
import {
	type KnowledgeBaseReadiness,
	TESTSET_STATUSES,
	type TestsetStatus,
	testsetStatusOf,
} from "./testset-readiness";
import type { TestsetSource, TestsetSummary } from "./testset-types";

export const TESTSET_SOURCES = [
	"generated",
	"user",
	"benchmark",
	"seed",
] as const;

export const TESTSET_SOURCE_TITLES: Record<TestsetSource, string> = {
	generated: "Made by AI agent",
	user: "Written by you",
	benchmark: "Official benchmark",
	seed: "Built in",
};

export const isTestsetSource = (value: string): value is TestsetSource =>
	TESTSET_SOURCES.some((source) => source === value);

export const countOfSource = (
	testsets: readonly TestsetSummary[],
	source: TestsetSource,
) => testsets.filter((testset) => testset.source === source).length;

export interface KnowledgeBaseLink {
	knowledgeBaseId: string | null;
	isListed: boolean;
}

/** The knowledge base a testset asks about, and whether this server still has it. */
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
	};
}

export interface TestsetFilters {
	source: TestsetSource | undefined;
	knowledgeBaseId: string | undefined;
	status?: TestsetStatus;
}

export const countOfStatus = (
	testsets: readonly TestsetSummary[],
	status: TestsetStatus,
	knowledgeBases: readonly KnowledgeBaseReadiness[],
) =>
	testsets.filter(
		(testset) => testsetStatusOf(testset, knowledgeBases) === status,
	).length;

/** The status filter reads readiness from the knowledge bases on this server. */
export const filteredTestsets = (
	testsets: readonly TestsetSummary[],
	{ source, knowledgeBaseId, status }: TestsetFilters,
	knowledgeBases: readonly KnowledgeBaseReadiness[] = [],
): TestsetSummary[] =>
	testsets.filter(
		(testset) =>
			(!source || testset.source === source) &&
			(!knowledgeBaseId ||
				primaryKnowledgeBaseId(testset.knowledge_base_ids) ===
					knowledgeBaseId) &&
			(!status || testsetStatusOf(testset, knowledgeBases) === status),
	);

export interface KnowledgeBaseFilterOption {
	knowledgeBaseId: string;
	label: string;
	testsetCount: number;
}

/** One option per knowledge base that a testset asks about, named when this server still has it. */
export function knowledgeBaseFilterOptions(
	testsets: readonly TestsetSummary[],
	nameOf: (knowledgeBaseId: string) => string | undefined,
): KnowledgeBaseFilterOption[] {
	const counts = new Map<string, number>();
	for (const testset of testsets) {
		const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
		if (knowledgeBaseId)
			counts.set(knowledgeBaseId, (counts.get(knowledgeBaseId) ?? 0) + 1);
	}
	return [...counts]
		.map(([knowledgeBaseId, testsetCount]) => ({
			knowledgeBaseId,
			label: nameOf(knowledgeBaseId) ?? knowledgeBaseId,
			testsetCount,
		}))
		.sort((first, second) => first.label.localeCompare(second.label));
}

export const testsetsSearchSchema = z.object({
	status: z.enum(TESTSET_STATUSES).optional().catch(undefined),
	source: z.enum(TESTSET_SOURCES).optional().catch(undefined),
	knowledgeBase: z.string().min(1).optional().catch(undefined),
});

export type TestsetsSearch = z.infer<typeof testsetsSearchSchema>;
