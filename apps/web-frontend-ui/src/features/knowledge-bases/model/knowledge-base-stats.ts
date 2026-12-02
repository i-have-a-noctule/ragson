import type { KnowledgeBaseInfo } from "./knowledge-base-types";

export interface KnowledgeBaseStats {
	total: number;
	indexed: number;
	documents: number;
	chunks: number;
	failed: number;
}

export function knowledgeBaseStats(
	knowledgeBases: readonly Pick<
		KnowledgeBaseInfo,
		"ingested" | "documents" | "chunks" | "last_ingestion_error"
	>[],
): KnowledgeBaseStats {
	return knowledgeBases.reduce<KnowledgeBaseStats>(
		(stats, base) => ({
			total: stats.total + 1,
			indexed: stats.indexed + (base.ingested ? 1 : 0),
			documents: stats.documents + base.documents,
			chunks: stats.chunks + base.chunks,
			failed: stats.failed + (base.last_ingestion_error ? 1 : 0),
		}),
		{ total: 0, indexed: 0, documents: 0, chunks: 0, failed: 0 },
	);
}

export interface IndexBlocker {
	unindexedCount: number;
	continueWith: KnowledgeBaseInfo | undefined;
}

/** Knowledge bases without an index block experiments; the user can continue only their own ones. */
export function indexBlocker(
	knowledgeBases: readonly KnowledgeBaseInfo[],
): IndexBlocker {
	const unindexed = knowledgeBases.filter((base) => !base.ingested);
	return {
		unindexedCount: unindexed.length,
		continueWith: unindexed.find((base) => base.origin !== "built_in"),
	};
}
