import { isRecord } from "@/shared/lib/records";
import type { RetrievedChunk, TraceStep } from "./playground-types";

const isRetrievedChunk = (candidate: unknown): candidate is RetrievedChunk =>
	isRecord(candidate) &&
	typeof candidate.chunk_id === "string" &&
	typeof candidate.concept_path === "string" &&
	typeof candidate.text === "string" &&
	typeof candidate.score === "number" &&
	isRecord(candidate.signals) &&
	isRecord(candidate.concept);

export function detailChunks(
	step: TraceStep | undefined,
	key: string,
): RetrievedChunk[] | null {
	const detailValue = step?.detail?.[key];
	return Array.isArray(detailValue) && detailValue.every(isRetrievedChunk)
		? detailValue
		: null;
}

export function detailRecord(
	step: TraceStep,
	key: string,
): Record<string, unknown> {
	const detailValue = step.detail?.[key];
	return isRecord(detailValue) ? detailValue : {};
}
