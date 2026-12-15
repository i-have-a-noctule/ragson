import {
	type KnowledgeBaseReadiness,
	testsetAttentionOf,
} from "./testset-readiness";
import type { TestsetSource, TestsetSummary } from "./testset-types";

export interface TestsetStats {
	total: number;
	cases: number;
	bySource: Record<TestsetSource, number>;
	knowledgeBases: number;
	coveredKnowledgeBases: number;
	readyToRun: number;
}

/** The figures above the Testsets table: totals, knowledge bases with a testset, and testsets that can run now. */
export function testsetStats(
	testsets: readonly Pick<
		TestsetSummary,
		"case_count" | "source" | "knowledge_base_ids"
	>[],
	knowledgeBases: readonly KnowledgeBaseReadiness[],
): TestsetStats {
	const bySource: Record<TestsetSource, number> = {
		generated: 0,
		user: 0,
		benchmark: 0,
		seed: 0,
	};
	for (const testset of testsets) bySource[testset.source] += 1;
	return {
		total: testsets.length,
		cases: testsets.reduce((sum, testset) => sum + testset.case_count, 0),
		bySource,
		knowledgeBases: knowledgeBases.length,
		coveredKnowledgeBases: knowledgeBases.filter((knowledgeBase) =>
			testsets.some((testset) =>
				testset.knowledge_base_ids.includes(knowledgeBase.id),
			),
		).length,
		readyToRun: testsets.filter(
			(testset) => testsetAttentionOf(testset, knowledgeBases) === null,
		).length,
	};
}
