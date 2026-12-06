import { formatDateTime, formatInt } from "@/shared/lib/format";
import { chunkerInfo } from "./chunkers";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";

export type PipelineStageId = "sources" | "okf" | "chunks" | "vectors";

export type StageSignal = "live" | "idle" | "building" | "failed";

export interface PipelineStage {
	id: PipelineStageId;
	label: string;
	value: string;
	detail: string;
	signal: StageSignal;
}

export type KnowledgeBaseState =
	| "ready"
	| "building"
	| "needs_attention"
	| "not_indexed";

const ORIGIN_LABELS: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded: "Uploaded documents",
	imported: "Imported OKF bundle",
	built_in: "Built-in corpus",
};

const indexCountLabel = (count: number) =>
	count === 1 ? "1 index" : `${formatInt(count)} indexes`;

export function knowledgeBaseState(
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): KnowledgeBaseState {
	if (indexes.some((index) => index.status === "building")) return "building";
	if (
		knowledgeBase.last_ingestion_error ||
		indexes.some((index) => index.status === "failed")
	)
		return "needs_attention";
	if (indexes.length === 0 && !knowledgeBase.ingested) return "not_indexed";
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
	for (const index of indexes) {
		if (index.status !== "failed") continue;
		const detail = index.error ?? MISSING_REASON;
		const isKeyRejected = isKeyRejectedError(detail);
		reasons.push({
			key: `index:${index.index_id}`,
			stage: "vectors",
			summary: isKeyRejected
				? `Index ${index.index_id} failed: the API key was rejected.`
				: `Index ${index.index_id} failed to build.`,
			detail,
			isKeyRejected,
		});
	}
	return reasons;
}

export function pipelineStages(
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): PipelineStage[] {
	const defaultIndex = indexes.find((index) => index.is_default);
	const building = indexes.find((index) => index.status === "building");
	const failed = indexes.find((index) => index.status === "failed");

	const vectorsDetail = building
		? `Building ${building.index_id}`
		: failed
			? `${failed.index_id} failed`
			: indexes.length
				? indexCountLabel(indexes.length)
				: "No index yet";
	const vectorsSignal: StageSignal = building
		? "building"
		: failed
			? "failed"
			: defaultIndex
				? "live"
				: "idle";

	return [
		{
			id: "sources",
			label: "Sources",
			value: ORIGIN_LABELS[knowledgeBase.origin],
			detail: knowledgeBase.last_ingested_at
				? `Ingested ${formatDateTime(knowledgeBase.last_ingested_at)}`
				: "Not ingested yet",
			signal: knowledgeBase.last_ingestion_error ? "failed" : "live",
		},
		{
			id: "okf",
			label: "OKF markdown",
			value: "Converted",
			detail: "Every index reads this copy",
			signal: "live",
		},
		defaultIndex
			? {
					id: "chunks",
					label: "Chunks",
					value: defaultIndex.chunker
						? chunkerInfo(defaultIndex.chunker).label
						: "Not recorded",
					detail: `${formatInt(defaultIndex.chunks)} chunks in the default index`,
					signal: "live",
				}
			: {
					id: "chunks",
					label: "Chunks",
					value: "Not chosen",
					detail: "Choose how to split the documents",
					signal: "idle",
				},
		{
			id: "vectors",
			label: "Vectors",
			value:
				defaultIndex?.embedding_model ??
				knowledgeBase.embedding_model ??
				(defaultIndex ? "Server default" : "Not built"),
			detail: vectorsDetail,
			signal: vectorsSignal,
		},
	];
}
