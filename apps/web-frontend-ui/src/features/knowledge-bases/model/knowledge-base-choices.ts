import { formatDate, formatInt } from "@/shared/lib/format";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";

export const NO_INDEX_REASON = "Build an index to use this knowledge base";

const creationTimeOf = (knowledgeBase: KnowledgeBaseInfo) =>
	knowledgeBase.created_at ? Date.parse(knowledgeBase.created_at) : null;

/** Knowledge bases with an index first, then the newest first; those without a creation date (built in) last. */
export function orderKnowledgeBaseChoices(
	knowledgeBases: readonly KnowledgeBaseInfo[],
): KnowledgeBaseInfo[] {
	return [...knowledgeBases].sort((first, second) => {
		if (first.ingested !== second.ingested) return first.ingested ? -1 : 1;
		const firstTime = creationTimeOf(first);
		const secondTime = creationTimeOf(second);
		if (firstTime === secondTime) return first.id.localeCompare(second.id);
		if (firstTime === null) return 1;
		if (secondTime === null) return -1;
		return secondTime - firstTime;
	});
}

export function describeKnowledgeBaseChoice(
	knowledgeBase: KnowledgeBaseInfo,
): string {
	const documents = `${formatInt(knowledgeBase.documents)} ${knowledgeBase.documents === 1 ? "document" : "documents"}`;
	if (knowledgeBase.created_at)
		return `${documents} · Created ${formatDate(knowledgeBase.created_at)}`;
	if (knowledgeBase.origin === "built_in") return `${documents} · Built in`;
	return documents;
}
