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
