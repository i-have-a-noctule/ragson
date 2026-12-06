import { formatInt } from "@/shared/lib/format";
import type {
	ChunkerName,
	ChunkingConfig,
	IndexInfo,
} from "./knowledge-base-types";

export const DEFAULT_INDEX_ID = "default";

export interface ChunkingParameter {
	key: string;
	label: string;
	hint: string;
	min: number;
	max: number;
	defaultValue: number;
}

export interface ChunkerInfo {
	id: ChunkerName;
	label: string;
	summary: string;
	goodFor: string;
	parameters: ChunkingParameter[];
}

const CHUNK_SIZE_PARAMETER: ChunkingParameter = {
	key: "chunk_size",
	label: "Chunk size",
	hint: "Maximum characters per chunk.",
	min: 100,
	max: 8000,
	defaultValue: 1000,
};

const CHUNK_OVERLAP_PARAMETER: ChunkingParameter = {
	key: "chunk_overlap",
	label: "Overlap",
	hint: "Characters repeated between neighbouring chunks. Must be smaller than the chunk size.",
	min: 0,
	max: 7999,
	defaultValue: 200,
};

// Mirrors packages/rag-sdk/src/rag_sdk/chunking/schemas.py: keep bounds and defaults in sync.
export const CHUNKERS: ChunkerInfo[] = [
	{
		id: "recursive",
		label: "Recursive split",
		summary:
			"Splits on paragraphs first, then lines, sentences and words, until every chunk fits the size.",
		goodFor: "The usual starting point. Respects structure without parsing it.",
		parameters: [CHUNK_SIZE_PARAMETER, CHUNK_OVERLAP_PARAMETER],
	},
	{
		id: "fixed_size",
		label: "Fixed size",
		summary:
			"Cuts the text every N characters with an overlap, ignoring structure.",
		goodFor: "A baseline. Expect chunks that start or end mid-sentence.",
		parameters: [CHUNK_SIZE_PARAMETER, CHUNK_OVERLAP_PARAMETER],
	},
	{
		id: "sentence",
		label: "Sentence window",
		summary:
			"Groups consecutive sentences, so no sentence is ever cut in half.",
		goodFor: "Prose and FAQs. Weak on tables, code and long lists.",
		parameters: [
			{
				key: "sentences_per_chunk",
				label: "Sentences per chunk",
				hint: "How many sentences each chunk holds.",
				min: 1,
				max: 50,
				defaultValue: 5,
			},
			{
				key: "sentence_overlap",
				label: "Sentence overlap",
				hint: "Sentences repeated between neighbouring chunks.",
				min: 0,
				max: 49,
				defaultValue: 1,
			},
		],
	},
	{
		id: "markdown_headings",
		label: "Markdown sections",
		summary: "One chunk per heading section, labelled with its heading path.",
		goodFor: "Well structured documents such as wikis, runbooks and specs.",
		parameters: [
			{
				key: "min_section_characters",
				label: "Minimum section size",
				hint: "Sections shorter than this merge into the previous one.",
				min: 0,
				max: 4000,
				defaultValue: 200,
			},
		],
	},
	{
		id: "semantic",
		label: "Semantic",
		summary:
			"Embeds every sentence and cuts where the meaning shifts the most.",
		goodFor:
			"Documents that drift between topics. Slowest to build: one embedding per sentence.",
		parameters: [
			{
				key: "breakpoint_percentile",
				label: "Breakpoint percentile",
				hint: "Cut where the distance between sentences is above this percentile. Higher means fewer, larger chunks.",
				min: 50,
				max: 99,
				defaultValue: 95,
			},
			{
				key: "sentence_buffer_size",
				label: "Sentence buffer",
				hint: "Neighbouring sentences embedded with each one to smooth the signal.",
				min: 0,
				max: 5,
				defaultValue: 1,
			},
			{
				key: "max_chunk_characters",
				label: "Maximum chunk size",
				hint: "Long topics are split again to stay under this many characters.",
				min: 100,
				max: 8000,
				defaultValue: 2000,
			},
		],
	},
	{
		id: "whole_doc",
		label: "Whole document",
		summary: "Each document is a single chunk.",
		goodFor: "An upper bound on context size, and very short documents.",
		parameters: [],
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
// apps/server/src/rag_server/application/indexes/service.py.
const BREADCRUMB_INDEX_SUFFIX = "-breadcrumb";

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

export const indexIdFor = (config: ChunkingConfig): string =>
	config.include_breadcrumb
		? `${chunkerIndexIdFor(config)}${BREADCRUMB_INDEX_SUFFIX}`
		: chunkerIndexIdFor(config);

export function describeIndex(index: IndexInfo): string {
	if (index.chunking) return describeChunking(index.chunking);
	return index.chunker
		? `${index.chunker} (parameters not recorded)`
		: "Chunking not recorded";
}

export const chunkerLabelOf = (index: IndexInfo): string =>
	index.chunker ? chunkerInfo(index.chunker).label : "Not recorded";
