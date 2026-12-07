export const NO_KNOWLEDGE_BASE_LABEL = "No knowledge base";

export const primaryKnowledgeBaseId = (knowledgeBaseIds: readonly string[]) =>
	knowledgeBaseIds[0] ?? null;
