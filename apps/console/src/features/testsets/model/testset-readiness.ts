import { primaryKnowledgeBaseId } from "./testset-knowledge-bases";
import type { TestsetSummary } from "./testset-types";

export interface KnowledgeBaseReadiness {
	id: string;
	ingested: boolean;
}

export type TestsetAttention =
	| "no-knowledge-base"
	| "knowledge-base-missing"
	| "no-index"
	| "no-cases";

export const TESTSET_ATTENTION_MESSAGES: Record<TestsetAttention, string> = {
	"no-knowledge-base":
		"Not linked to a knowledge base, so experiments can not run on it.",
	"knowledge-base-missing":
		"Its knowledge base is not on this server, so experiments can not run on it.",
	"no-index":
		"Its knowledge base has no index yet. Build one to run experiments on this test set.",
	"no-cases": "It has no case yet. Add cases to run experiments on it.",
};

/** Why experiments can not run on a testset yet, or null when they can. */
export function testsetAttentionOf(
	testset: Pick<TestsetSummary, "case_count" | "knowledge_base_ids">,
	knowledgeBases: readonly KnowledgeBaseReadiness[],
): TestsetAttention | null {
	const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	if (!knowledgeBaseId) return "no-knowledge-base";
	const knowledgeBase = knowledgeBases.find(
		(candidate) => candidate.id === knowledgeBaseId,
	);
	if (!knowledgeBase) return "knowledge-base-missing";
	if (!knowledgeBase.ingested) return "no-index";
	if (testset.case_count === 0) return "no-cases";
	return null;
}

export const TESTSET_STATUSES = ["ready", "not_ready", "attention"] as const;

export type TestsetStatus = (typeof TESTSET_STATUSES)[number];

export const TESTSET_STATUS_TITLES: Record<TestsetStatus, string> = {
	ready: "Ready to run",
	not_ready: "Not ready",
	attention: "Needs attention",
};

/** A step the user has not taken yet, not a failure: the testset waits for it. */
const PENDING_REASONS: ReadonlySet<TestsetAttention> = new Set([
	"no-index",
	"no-cases",
]);

export const isPendingReason = (reason: TestsetAttention): boolean =>
	PENDING_REASONS.has(reason);

export const isTestsetStatus = (value: string): value is TestsetStatus =>
	TESTSET_STATUSES.some((status) => status === value);

export const testsetStatusOf = (
	testset: Pick<TestsetSummary, "case_count" | "knowledge_base_ids">,
	knowledgeBases: readonly KnowledgeBaseReadiness[],
): TestsetStatus => {
	const reason = testsetAttentionOf(testset, knowledgeBases);
	if (reason === null) return "ready";
	return isPendingReason(reason) ? "not_ready" : "attention";
};
