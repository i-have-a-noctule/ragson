import { formatInt } from "@/shared/lib/format";
import {
	type KnowledgeBaseReadiness,
	type TestsetStatus,
	testsetStatusOf,
} from "./testset-readiness";
import type { TestsetSource, TestsetSummary } from "./testset-types";

export interface TestsetStats {
	total: number;
	cases: number;
	bySource: Record<TestsetSource, number>;
	knowledgeBases: number;
	coveredKnowledgeBases: number;
	readyToRun: number;
	notReady: number;
	needAttention: number;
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
	const byStatus: Record<TestsetStatus, number> = {
		ready: 0,
		not_ready: 0,
		attention: 0,
	};
	for (const testset of testsets) {
		bySource[testset.source] += 1;
		byStatus[testsetStatusOf(testset, knowledgeBases)] += 1;
	}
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
		readyToRun: byStatus.ready,
		notReady: byStatus.not_ready,
		needAttention: byStatus.attention,
	};
}

/** The note under Ready to run: what keeps the other testsets from running. */
export function readinessNote({
	notReady,
	needAttention,
}: Pick<TestsetStats, "notReady" | "needAttention">): string {
	const parts = [
		notReady > 0 ? `${formatInt(notReady)} not ready` : null,
		needAttention > 0
			? `${formatInt(needAttention)} ${needAttention === 1 ? "needs" : "need"} attention`
			: null,
	].filter((part) => part !== null);
	return parts.length > 0 ? parts.join(" · ") : "Every test set can run";
}
