import { lacksDefaultIndex } from "./index-catalog";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";

export type PipelineStageId = "sources" | "okf" | "chunks" | "vectors";

export type KnowledgeBaseState =
	"ready" | "building" | "needs_attention" | "not_indexed";

export const ORIGIN_LABELS: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded: "Uploaded documents",
	imported: "Imported OKF bundle",
	built_in: "Built-in corpus",
	benchmark: "Official benchmark",
};

export const NO_INDEX_NOTES: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded: "No index yet. Choose how to split the documents.",
	imported: "No index yet. Choose how to split the documents.",
	built_in: "No index yet. Choose how to split the documents.",
	benchmark: "No index yet. Build one to run experiments.",
};

export function knowledgeBaseState(
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): KnowledgeBaseState {
	if (indexes.some((index) => index.status === "building")) return "building";
	if (
		knowledgeBase.last_ingestion_error ||
		indexes.some((index) => index.status === "failed" || index.error)
	)
		return "needs_attention";
	if (indexes.length === 0 && !knowledgeBase.ingested) return "not_indexed";
	if (lacksDefaultIndex(indexes)) return "needs_attention";
	return "ready";
}

export interface AttentionReason {
	key: string;
	stage: PipelineStageId;
	summary: string;
	detail: string;
	/** The provider refused the API key: the fix is a connection on Models, not a step here. */
	isKeyRejected: boolean;
}

const MISSING_REASON = "The server did not report a reason.";

// The backend reports a rejected key only in the error text (ProviderAuthenticationError messages).
const KEY_REJECTED_PATTERN = /authentication failed|api key/i;

const isKeyRejectedError = (error: string) => KEY_REJECTED_PATTERN.test(error);

function ingestionSummary(isKeyRejected: boolean, wasIngested: boolean) {
	const cause = isKeyRejected
		? "The API key was rejected."
		: wasIngested
			? "The last ingestion failed."
			: "Ingestion failed.";
	const effect = wasIngested
		? "Questions still search the previous chunks."
		: "Nothing to search yet.";
	return `${cause} ${effect}`;
}

export function attentionReasons(
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): AttentionReason[] {
	const reasons: AttentionReason[] = [];
	if (knowledgeBase.last_ingestion_error) {
		const isKeyRejected = isKeyRejectedError(
			knowledgeBase.last_ingestion_error,
		);
		reasons.push({
			key: "ingestion",
			stage: "sources",
			summary: ingestionSummary(isKeyRejected, knowledgeBase.ingested),
			detail: knowledgeBase.last_ingestion_error,
			isKeyRejected,
		});
	}
	if (lacksDefaultIndex(indexes))
		reasons.push({
			key: "default-index",
			stage: "vectors",
			summary: "No default index. Make one of its ready indexes the default.",
			detail:
				"A new experiment contender and every search that names no index use the default index.",
			isKeyRejected: false,
		});
	for (const index of indexes) {
		if (index.status !== "failed" && !index.error) continue;
		const detail = index.error ?? MISSING_REASON;
		const isKeyRejected = isKeyRejectedError(detail);
		reasons.push({
			key: `index:${index.index_id}`,
			stage: "vectors",
			summary: isKeyRejected
				? `Index ${index.index_id} failed: the API key was rejected.`
				: index.status === "failed"
					? `Index ${index.index_id} failed to build.`
					: `The last build of index ${index.index_id} failed. Questions still search the previous chunks.`,
			detail,
			isKeyRejected,
		});
	}
	return reasons;
}
