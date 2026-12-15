import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import type { ContextCalls } from "../model/chunk-context";
import {
	PREVIEW_DEBOUNCE_MS,
	previewAvailability,
	WHOLE_DOCUMENT_CHUNKING,
} from "../model/chunking-preview";
import {
	DEFAULT_INDEX_OPTIONS,
	type IndexOptions,
} from "../model/index-options";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { FIRST_PAGE } from "../model/preview-pages";
import { chunkingPreviewQueryOptions } from "./knowledge-base-queries";

/**
 * The calls of a contextual build, read from the chunking preview. Semantic chunking is never
 * previewed for it: that preview embeds every sentence, so the count itself would cost money.
 */
export function useContextCalls(
	knowledgeBaseId: string,
	documentCount: number | undefined,
	chunking: ChunkingConfig | null,
	options: IndexOptions = DEFAULT_INDEX_OPTIONS,
): ContextCalls {
	const isContextual = chunking?.chunk_context === "contextual";
	const isCountable =
		isContextual &&
		chunking.chunker !== "semantic" &&
		previewAvailability(documentCount) === "available";
	const countedChunking = useDebouncedValue(
		JSON.stringify(chunking ?? WHOLE_DOCUMENT_CHUNKING),
		PREVIEW_DEBOUNCE_MS,
	);
	const isSettled = countedChunking === JSON.stringify(chunking);
	const preview = useQuery({
		...chunkingPreviewQueryOptions(
			knowledgeBaseId,
			chunking ?? WHOLE_DOCUMENT_CHUNKING,
			FIRST_PAGE,
			null,
			null,
			options,
		),
		enabled: isCountable && isSettled,
	});
	if (!isContextual || !isCountable || preview.isError)
		return { status: "counted", calls: null };
	if (!isSettled || !preview.data || preview.isPlaceholderData)
		return { status: "counting" };
	return {
		status: "counted",
		calls: preview.data.knowledge_base_summary?.context_calls ?? null,
	};
}
