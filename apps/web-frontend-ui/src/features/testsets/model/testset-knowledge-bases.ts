export const NO_KNOWLEDGE_BASE_LABEL = "No knowledge base";

export const primaryKnowledgeBaseId = (knowledgeBaseIds: readonly string[]) =>
	knowledgeBaseIds[0] ?? null;

/** How many testsets name each knowledge base; a testset written for two counts for both. */
export function testsetCountsByKnowledgeBase(
	testsets: readonly { knowledge_base_ids: readonly string[] }[],
): ReadonlyMap<string, number> {
	const counts = new Map<string, number>();
	for (const testset of testsets)
		for (const knowledgeBaseId of new Set(testset.knowledge_base_ids))
			counts.set(knowledgeBaseId, (counts.get(knowledgeBaseId) ?? 0) + 1);
	return counts;
}
