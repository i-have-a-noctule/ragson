// Mirrors KNOWLEDGE_BASE_ID_PATTERN in rag_server/application/knowledge_base_drafts/storage.py.
const KNOWLEDGE_BASE_ID_PATTERN = /^[a-z0-9][a-z0-9_]{0,36}$/;
const MAXIMUM_KNOWLEDGE_BASE_ID_LENGTH = 37;
const COMBINING_MARKS = /\p{M}/gu;
const NON_ID_CHARACTERS = /[^a-z0-9]+/g;
const EDGE_UNDERSCORES = /^_+|_+$/g;

export function knowledgeBaseIdFromName(name: string): string {
	return name
		.normalize("NFKD")
		.replace(COMBINING_MARKS, "")
		.toLowerCase()
		.replace(NON_ID_CHARACTERS, "_")
		.replace(EDGE_UNDERSCORES, "")
		.slice(0, MAXIMUM_KNOWLEDGE_BASE_ID_LENGTH)
		.replace(EDGE_UNDERSCORES, "");
}

export const isValidKnowledgeBaseId = (knowledgeBaseId: string) =>
	KNOWLEDGE_BASE_ID_PATTERN.test(knowledgeBaseId);

export function newKnowledgeBaseIdProblem(
	knowledgeBaseId: string,
	knownIds: readonly string[],
): string | null {
	if (!isValidKnowledgeBaseId(knowledgeBaseId))
		return "Use a name with at least one letter or digit.";
	if (knownIds.includes(knowledgeBaseId))
		return `A knowledge base with the id ${knowledgeBaseId} already exists.`;
	return null;
}
