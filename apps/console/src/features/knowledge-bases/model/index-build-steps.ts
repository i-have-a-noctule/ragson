import { formatInt } from "@/shared/lib/format";
import { describeParser, type IndexOptions } from "./index-options";

export type IndexBuildStep = 1 | 2;

export const INDEX_BUILD_STEPS: readonly IndexBuildStep[] = [1, 2];

export const INDEX_BUILD_STEP_TITLES: Record<IndexBuildStep, string> = {
	1: "Cut the documents",
	2: "Embed and store",
};

/** The choices of step 1 in one line: the strategy, its settings, and the parser when the index has its own. */
export const cuttingSummary = (
	chunkerLabel: string,
	chunkingSettings: string,
	options: IndexOptions,
): string =>
	[
		chunkerLabel,
		chunkingSettings,
		options.parser ? `read by ${describeParser(options)}` : "",
	]
		.filter(Boolean)
		.join(" · ");

/** The size of the embedding work: the shorter vector size, then the chunks. */
export const describeEmbeddingWork = (
	options: IndexOptions,
	chunksToEmbed: string,
): string =>
	options.embedding_dimensions
		? `Cut to ${formatInt(options.embedding_dimensions)} · ${chunksToEmbed}`
		: chunksToEmbed;
