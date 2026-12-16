import { formatInt } from "@/shared/lib/format";
import {
	DEFAULT_INDEX_OPTIONS,
	type IndexOptions,
	optionsSuffix,
} from "./index-options";
import type {
	ChunkContextMode,
	ChunkerName,
	ChunkingConfig,
	IndexInfo,
	KnowledgeBaseInfo,
} from "./knowledge-base-types";

export const DEFAULT_INDEX_ID = "default";

export interface ChunkerInfo {
	id: ChunkerName;
	label: string;
	summary: string;
	goodFor: string;
}

// The copy of each chunker. Its parameters, bounds and defaults come from GET /knowledge-bases/chunkers.
export const CHUNKERS: ChunkerInfo[] = [
	{
		id: "recursive",
		label: "Recursive split",
		summary:
			"Splits on paragraphs first, then lines, sentences and words, until every chunk fits the size.",
		goodFor: "The usual starting point. Respects structure without parsing it.",
	},
	{
		id: "fixed_size",
		label: "Fixed size",
		summary:
			"Cuts the text every N characters with an overlap, ignoring structure.",
		goodFor: "A baseline. Expect chunks that start or end mid-sentence.",
	},
	{
		id: "sentence",
		label: "Sentence groups",
		summary:
			"Groups consecutive sentences, so no sentence is ever cut in half.",
		goodFor: "Prose and FAQs. Weak on tables, code and long lists.",
	},
	{
		id: "markdown_headings",
		label: "Markdown sections",
		summary: "One chunk per heading section, labelled with its heading path.",
		goodFor: "Well structured documents such as wikis, runbooks and specs.",
	},
	{
		id: "semantic",
		label: "Semantic",
		summary:
			"Embeds every sentence and cuts where the meaning shifts the most.",
		goodFor:
			"Documents that drift between topics. Slowest to build: one embedding per sentence.",
	},
	{
		id: "parent_child",
		label: "Parent-child",
		summary:
			"Searches small chunks, then gives the model the larger section around each match.",
		goodFor:
			"Precise facts inside long sections, such as manuals and policies.",
	},
	{
		id: "sentence_window",
		label: "Sentence window",
		summary:
			"Searches single sentences, then gives the model the sentences around each match.",
		goodFor: "Dense prose. Makes the most chunks, so the build is slower.",
	},
	{
		id: "whole_doc",
		label: "Whole document",
		summary: "Each document is a single chunk.",
		goodFor: "An upper bound on context size, and very short documents.",
	},
];

const CHUNKERS_BY_ID = new Map(
	CHUNKERS.map((chunker) => [chunker.id, chunker]),
);

export function chunkerInfo(id: ChunkerName): ChunkerInfo {
	return CHUNKERS_BY_ID.get(id) ?? CHUNKERS[0];
}

const BREADCRUMB_DESCRIPTION = ", with breadcrumbs";

function describeChunker(config: ChunkingConfig): string {
	switch (config.chunker) {
		case "recursive":
		case "fixed_size":
			return `${chunkerInfo(config.chunker).label}, ${formatInt(config.chunk_size)} characters, ${formatInt(config.chunk_overlap)} overlap`;
		case "sentence":
			return `Sentence groups, ${config.sentences_per_chunk} sentences, ${config.sentence_overlap} overlap`;
		case "markdown_headings":
			return `Markdown sections, ${formatInt(config.min_section_characters)} character minimum`;
		case "semantic":
			return `Semantic, p${config.breakpoint_percentile}, buffer ${config.sentence_buffer_size}, ${formatInt(config.max_chunk_characters)} character maximum`;
		case "parent_child":
			return `Parent-child, ${formatInt(config.parent_chunk_characters)} and ${formatInt(config.child_chunk_characters)} characters`;
		case "sentence_window":
			return `Sentence window, ${config.window_sentences} sentences on each side`;
		case "whole_doc":
			return "Whole document";
	}
}

const CHUNK_CONTEXT_DESCRIPTIONS: Record<ChunkContextMode, string> = {
	none: "",
	contextual: ", contextual",
	late: ", late chunking",
};

export const describeChunking = (config: ChunkingConfig): string =>
	[
		describeChunker(config),
		CHUNK_CONTEXT_DESCRIPTIONS[config.chunk_context],
		config.include_breadcrumb ? BREADCRUMB_DESCRIPTION : "",
	].join("");

/** The settings of a chunking without the name of its chunker, for example "1,000 characters, 200 overlap". */
export function describeChunkingSettings(config: ChunkingConfig): string {
	const text = describeChunking(config);
	const label = chunkerInfo(config.chunker).label;
	if (text === label) return "";
	return text.startsWith(`${label}, `) ? text.slice(label.length + 2) : text;
}

// Mirrors index_id_for and BREADCRUMB_INDEX_SUFFIX in
// apps/server/src/ragson_server/application/indexes/service.py.
const BREADCRUMB_INDEX_SUFFIX = "-breadcrumb";
const ROWS_AS_TEXT_INDEX_SUFFIX = "-rows";

function chunkerIndexIdFor(config: ChunkingConfig): string {
	switch (config.chunker) {
		case "whole_doc":
			return "whole-doc";
		case "fixed_size":
			return `fixed-size-${config.chunk_size}-${config.chunk_overlap}`;
		case "recursive":
			return `recursive-${config.chunk_size}-${config.chunk_overlap}`;
		case "sentence":
			return `sentence-${config.sentences_per_chunk}-${config.sentence_overlap}`;
		case "markdown_headings":
			return `markdown-headings-${config.min_section_characters}`;
		case "parent_child":
			return `parent-child-${config.parent_chunk_characters}-${config.child_chunk_characters}`;
		case "sentence_window":
			return `sentence-window-${config.window_sentences}`;
		case "semantic":
			return `semantic-p${config.breakpoint_percentile}-buffer${config.sentence_buffer_size}-max${config.max_chunk_characters}`;
	}
}

export function indexIdFor(
	config: ChunkingConfig,
	options: IndexOptions = DEFAULT_INDEX_OPTIONS,
): string {
	const rowsSuffix =
		config.tabular_strategy === "rows_as_text" ? ROWS_AS_TEXT_INDEX_SUFFIX : "";
	const breadcrumbSuffix = config.include_breadcrumb
		? BREADCRUMB_INDEX_SUFFIX
		: "";
	const contextSuffix =
		config.chunk_context === "none" ? "" : `-${config.chunk_context}`;
	return `${chunkerIndexIdFor(config)}${rowsSuffix}${contextSuffix}${breadcrumbSuffix}${optionsSuffix(options)}`;
}

export function describeIndex(index: IndexInfo): string {
	if (index.chunking) return describeChunking(index.chunking);
	return index.chunker
		? `${index.chunker} (parameters not recorded)`
		: "Chunking not recorded";
}

export const chunkerLabelOf = (index: IndexInfo): string =>
	index.chunker ? chunkerInfo(index.chunker).label : "Not recorded";

/** The chunker an index of this knowledge base starts on, and the note that says why. */
export interface ChunkerRecommendation {
	chunker: ChunkerName;
	label: string;
}

// Every concept of an OKF bundle is already a titled Markdown document, so its headings are the natural cuts.
const OKF_BUNDLE_RECOMMENDATION: ChunkerRecommendation = {
	chunker: "markdown_headings",
	label: "Recommended for OKF bundles",
};

export const chunkerRecommendationOf = (
	origin: KnowledgeBaseInfo["origin"],
): ChunkerRecommendation | null =>
	origin === "imported" ? OKF_BUNDLE_RECOMMENDATION : null;
