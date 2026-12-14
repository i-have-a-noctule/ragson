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
}

export const CHUNK_CONTEXT_ORDER: readonly ChunkContextMode[] = [
	"none",
	"contextual",
	"late",
];

export const CHUNK_CONTEXT_COPY: Record<ChunkContextMode, ChunkContextCopy> = {
	none: {
		label: "None",
		summary: "Each chunk is searched by its own text.",
		facts: ["Free"],
	},
	contextual: {
		label: "Contextual",
		summary:
			"A model writes one or two sentences that place each chunk in its document. The search reads them, the answer model does not.",
		facts: ["1 model call per chunk"],
	},
	late: {
		label: "Late chunking",
		summary:
			"The embedding model reads the document before it gives each chunk its vector. An overlap of 0 works best.",
		facts: ["Free", "Some local models"],
	},
};

/** The paid calls of a contextual build: null when the server can not count them without paying. */
export type ContextCalls =
	| { status: "counting" }
	| { status: "counted"; calls: number | null };

const FREE_REPEATS = "Chunks that did not change are free.";

export function describeContextCalls({ calls }: { calls: number | null }) {
	if (calls === null) return `One paid model call per chunk. ${FREE_REPEATS}`;
	if (calls === 0)
		return "No model calls: each document is one chunk, which needs no context.";
	const callWord = calls === 1 ? "call" : "calls";
	return `Up to ${formatInt(calls)} paid model ${callWord}. ${FREE_REPEATS}`;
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
