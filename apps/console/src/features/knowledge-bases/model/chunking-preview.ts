import { formatInt } from "@/shared/lib/format";
import type {
	ChunkingConfig,
	ChunkingPreview,
	ChunkPreview,
	ChunkSizeBucket,
} from "./knowledge-base-types";
import { DEFAULT_TABULAR_STRATEGY } from "./tabular-strategy";
import { overlapWithPrevious } from "./text-overlap";

// Mirrors DEFAULT_PREVIEW_DOCUMENTS_PER_PAGE in apps/server/src/ragson_server/application/ingestion/schemas.py.
export const PREVIEW_DOCUMENTS_PER_PAGE = 10;

export const PREVIEW_DEBOUNCE_MS = 350;

/** Stands in for the chunking of a preview that is not requested yet. */
export const WHOLE_DOCUMENT_CHUNKING: ChunkingConfig = {
	chunker: "whole_doc",
	include_breadcrumb: false,
	tabular_strategy: DEFAULT_TABULAR_STRATEGY,
	chunk_context: "none",
};

const MIN_HIGHLIGHTED_OVERLAP_CHARACTERS = 8;

// Each preview request chunks every document for the totals, which is too slow to browse past this size.
export const MAX_PREVIEW_DOCUMENTS = 10_000;

export type PreviewAvailability = "available" | "loading" | "too_large";

export function previewAvailability(
	documentCount: number | undefined,
): PreviewAvailability {
	if (documentCount === undefined) return "loading";
	return documentCount >= MAX_PREVIEW_DOCUMENTS ? "too_large" : "available";
}

export function chunkSizeLimit(chunking: ChunkingConfig): number | null {
	switch (chunking.chunker) {
		case "fixed_size":
		case "recursive":
			return chunking.chunk_size;
		case "semantic":
			return chunking.max_chunk_characters;
		case "parent_child":
			return chunking.child_chunk_characters;
		default:
			return null;
	}
}

export function bucketLabel(bucket: ChunkSizeBucket): string {
	if (bucket.upper_bound_characters === null) {
		return `${formatInt(bucket.lower_bound_characters)}+`;
	}
	if (bucket.lower_bound_characters === 0) {
		return `under ${formatInt(bucket.upper_bound_characters)}`;
	}
	return `${formatInt(bucket.lower_bound_characters)} to ${formatInt(bucket.upper_bound_characters - 1)}`;
}

export function highlightedOverlapLengths(chunks: ChunkPreview[]): number[] {
	return chunks.map((chunk, position) => {
		const previousChunk = chunks[position - 1];
		const overlapLength = previousChunk
			? overlapWithPrevious(previousChunk.text, chunk.text)
			: 0;
		return overlapLength >= MIN_HIGHLIGHTED_OVERLAP_CHARACTERS
			? overlapLength
			: 0;
	});
}

export function showsMissingOverlap(preview: ChunkingPreview): boolean {
	const asksForOverlap =
		preview.chunking.chunker === "recursive" &&
		preview.chunking.chunk_overlap > 0;
	const pageShowsNoOverlap = preview.documents.every((previewedDocument) =>
		highlightedOverlapLengths(previewedDocument.chunks).every(
			(overlapLength) => overlapLength === 0,
		),
	);
	return asksForOverlap && pageShowsNoOverlap;
}

export const describePreviewWork = (chunking: ChunkingConfig) =>
	chunking.chunker === "semantic"
		? "Embedding this page's sentences to find the topic shifts."
		: "Chunking the knowledge base.";
