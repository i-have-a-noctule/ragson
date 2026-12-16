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

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

/** The counts a chooser knows for one knowledge base; a count still loading is left out. */
export interface KnowledgeBaseChoiceCounts {
	indexes?: number;
	testsets?: number;
}

export function describeKnowledgeBaseChoice(
	knowledgeBase: KnowledgeBaseInfo,
	counts: KnowledgeBaseChoiceCounts = {},
): string {
	const parts = [counted(knowledgeBase.documents, "document", "documents")];
	if (knowledgeBase.origin === "benchmark") parts.unshift("Benchmark");
	if (counts.indexes !== undefined)
		parts.push(counted(counts.indexes, "index", "indexes"));
	if (counts.testsets !== undefined)
		parts.push(counted(counts.testsets, "test set", "test sets"));
	if (knowledgeBase.created_at)
		parts.push(`Created ${formatDate(knowledgeBase.created_at)}`);
	else if (knowledgeBase.origin === "built_in") parts.push("Built in");
	return parts.join(" · ");
}
