import {
	type LocalModelInfo,
	type ProviderSelection,
	supportsLateChunking,
} from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import type { ChunkContextMode } from "./knowledge-base-types";
import { READY, type Readiness } from "./step-readiness";

export interface ChunkContextCopy {
	label: string;
	summary: string;
	facts: readonly string[];
	goodFor: readonly string[];
	watchOutFor: readonly string[];
	/** The action that chooses the option from its explainer. */
	useLabel: string;
}

export const CHUNK_CONTEXT_ORDER: readonly ChunkContextMode[] = [
	"none",
	"contextual",
	"late",
];

export const CHUNK_CONTEXT_COPY: Record<ChunkContextMode, ChunkContextCopy> = {
	none: {
		label: "None",
		summary: "The search reads each chunk as it is.",
		facts: ["Free"],
		goodFor: [
			"Short documents, and chunks that name their own subject.",
			"A first index to compare the others against.",
		],
		watchOutFor: [
			"A chunk that starts with It or This loses its subject, so a question can miss it.",
		],
		useLabel: "Use no context",
	},
	contextual: {
		label: "Contextual",
		summary:
			"A model adds one or two sentences that say where the chunk comes from. The answer model does not read them.",
		facts: ["1 model call per chunk"],
		goodFor: [
			"Long documents whose chunks lose their subject, such as contracts and manuals.",
			"Hybrid search, because the word search reads the context too.",
		],
		watchOutFor: [
			"Each chunk is one model call. A rebuild pays only for the chunks that changed.",
			"A wrong context can bring the chunk to the wrong questions.",
		],
		useLabel: "Use contextual",
	},
	late: {
		label: "Late chunking",
		summary:
			"The model reads the document first, then gives each chunk its vector. An overlap of 0 works best.",
		facts: ["Free", "Some local models"],
		goodFor: [
			"Long documents, when you do not want to pay for model calls.",
			"Vector search with a local model that reads long texts.",
		],
		watchOutFor: [
			"It works only with a local model that gives token vectors, such as nomic-embed-text v1.5.",
			"A document longer than the limit of the model is read in parts.",
			"The word search and the reranker still read the plain chunk.",
		],
		useLabel: "Use late chunking",
	},
};

/** The paid calls of a contextual build: null when the server can not count them without paying. */
export type ContextCalls =
	{ status: "counting" } | { status: "counted"; calls: number | null };

const FREE_REPEATS = "Chunks that did not change are free.";

export function describeContextCalls(
	{ calls }: { calls: number | null },
	usesPlan: boolean,
) {
	const model = usesPlan ? "model" : "paid model";
	if (calls === null) return `One ${model} call per chunk. ${FREE_REPEATS}`;
	if (calls === 0)
		return "No model calls: each document is one chunk, which needs no context.";
	const callWord = calls === 1 ? "call" : "calls";
	return `Up to ${formatInt(calls)} ${model} ${callWord}. ${FREE_REPEATS}`;
}

/** Why late chunking can not run with this embedding model; null when it can, or is not known yet. */
export function lateChunkingProblem(
	embedding: ProviderSelection | null,
	localModels: readonly LocalModelInfo[] | undefined,
): string | null {
	if (embedding === null || localModels === undefined) return null;
	return supportsLateChunking(embedding, localModels)
		? null
		: `${embedding.model} does not give token vectors for it. Use a local model such as nomic-embed-text v1.5.`;
}

/** A contextual build waits until its model and its size are on the screen. */
export function chunkContextReadiness(
	mode: ChunkContextMode,
	contextModel: string | null,
	contextCalls: ContextCalls,
): Readiness {
	if (mode !== "contextual") return READY;
	if (contextModel === null)
		return {
			ready: false,
			reason: "Choose a Chunk context LLM or an LLM in Models.",
		};
	return contextCalls.status === "counting"
		? { ready: false, reason: "Counting the model calls of this build." }
		: READY;
}
