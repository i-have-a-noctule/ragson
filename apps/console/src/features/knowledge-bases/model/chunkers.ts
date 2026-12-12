import { formatInt } from "@/shared/lib/format";
import type {
	ChunkerName,
	ChunkingConfig,
	IndexInfo,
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
		label: "Sentence window",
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
			return `Sentence window, ${config.sentences_per_chunk} sentences, ${config.sentence_overlap} overlap`;
		case "markdown_headings":
			return `Markdown sections, ${formatInt(config.min_section_characters)} character minimum`;
		case "semantic":
			return `Semantic, p${config.breakpoint_percentile}, buffer ${config.sentence_buffer_size}, ${formatInt(config.max_chunk_characters)} character maximum`;
		case "whole_doc":
			return "Whole document";
	}
}

export const describeChunking = (config: ChunkingConfig): string =>
	config.include_breadcrumb
		? `${describeChunker(config)}${BREADCRUMB_DESCRIPTION}`
		: describeChunker(config);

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
		case "semantic":
			return `semantic-p${config.breakpoint_percentile}-buffer${config.sentence_buffer_size}-max${config.max_chunk_characters}`;
	}
}

export function indexIdFor(config: ChunkingConfig): string {
	const rowsSuffix =
		config.tabular_strategy === "rows_as_text" ? ROWS_AS_TEXT_INDEX_SUFFIX : "";
	const breadcrumbSuffix = config.include_breadcrumb
		? BREADCRUMB_INDEX_SUFFIX
		: "";
	return `${chunkerIndexIdFor(config)}${rowsSuffix}${breadcrumbSuffix}`;
}

export function describeIndex(index: IndexInfo): string {
	if (index.chunking) return describeChunking(index.chunking);
	return index.chunker
		? `${index.chunker} (parameters not recorded)`
		: "Chunking not recorded";
}

export const chunkerLabelOf = (index: IndexInfo): string =>
	index.chunker ? chunkerInfo(index.chunker).label : "Not recorded";
