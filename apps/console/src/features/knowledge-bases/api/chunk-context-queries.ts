import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import type { ContextCalls } from "../model/chunk-context";
import { previewAvailability } from "../model/chunking-preview";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { FIRST_PAGE } from "../model/preview-pages";
import { chunkingPreviewQueryOptions } from "./knowledge-base-queries";

const COUNT_DEBOUNCE_MS = 350;
const ANY_CHUNKING: ChunkingConfig = {
	chunker: "whole_doc",
	include_breadcrumb: false,
	tabular_strategy: "table_profiles",
	chunk_context: "none",
};

/**
 * The calls of a contextual build, read from the chunking preview. Semantic chunking is never
 * previewed for it: that preview embeds every sentence, so the count itself would cost money.
 */
export function useContextCalls(
	knowledgeBaseId: string,
	documentCount: number | undefined,
	chunking: ChunkingConfig | null,
): ContextCalls {
	const isContextual = chunking?.chunk_context === "contextual";
	const availability = previewAvailability(documentCount);
	const isCountable =
		isContextual &&
		chunking.chunker !== "semantic" &&
		availability !== "too_large";
	const countedChunking = useDebouncedValue(
		JSON.stringify(chunking ?? ANY_CHUNKING),
		COUNT_DEBOUNCE_MS,
	);
	const isSettled = countedChunking === JSON.stringify(chunking);
	const preview = useQuery({
		...chunkingPreviewQueryOptions(
			knowledgeBaseId,
			chunking ?? ANY_CHUNKING,
			FIRST_PAGE,
			null,
		),
		enabled: isCountable && availability === "available" && isSettled,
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
