import {
	CHUNKERS,
	chunkerInfo,
	DEFAULT_INDEX_ID,
	indexIdFor,
} from "./chunkers";
import { type IndexOptions, splitIndexOptions } from "./index-options";
import type { ChunkerName, ChunkingConfig } from "./knowledge-base-types";

/**
 * A short name for an index id: the chunker, its first parameter, its context mode and the options
 * that are not at their default, for example "Semantic p95 · Contextual · Docling · 512 · int8".
 * Every other part of the id is counted, not shown.
 */
export interface IndexLabel {
	text: string;
	/** The parts of the id that the text leaves out; the full id shows on hover. */
	hiddenParts: number;
}

// Mirrors the parts of index_id_for in apps/server/src/ragson_server/application/indexes/service.py.
const CONTEXT_SUFFIXES: readonly (readonly [string, string])[] = [
	["-contextual", "Contextual"],
	["-late", "Late chunking"],
];
const FLAG_SUFFIXES = ["-breadcrumb", "-rows"] as const;
const DEFAULT_INDEX_LABEL = "Default index";

const chunkerPrefix = (chunker: ChunkerName) => chunker.replaceAll("_", "-");

// The longest prefix first, so "sentence-window-3" is not read as "sentence".
const CHUNKER_PREFIXES = CHUNKERS.map((chunker) => ({
	chunker: chunker.id,
	prefix: chunkerPrefix(chunker.id),
})).sort((first, second) => second.prefix.length - first.prefix.length);

function withoutSuffix(text: string, suffix: string): string | null {
	return text.endsWith(suffix) ? text.slice(0, -suffix.length) : null;
}

/**
 * The id a label reads. The `default` id names no chunking, so an index that the server sends with
 * its chunking reads by the id that chunking would have; without it, the label is "Default index".
 */
export const indexLabelSource = (
	indexId: string,
	chunking?: ChunkingConfig | null,
	options?: IndexOptions,
): string =>
	indexId === DEFAULT_INDEX_ID && chunking
		? indexIdFor(chunking, options)
		: indexId;

export function indexLabelOf(
	indexId: string,
	chunking?: ChunkingConfig | null,
	options?: IndexOptions,
): IndexLabel {
	const source = indexLabelSource(indexId, chunking, options);
	if (source !== indexId) return indexLabelOf(source);
	if (indexId === DEFAULT_INDEX_ID)
		return { text: DEFAULT_INDEX_LABEL, hiddenParts: 0 };
	// The options end the id, so they come off first.
	const { chunkingId, optionLabels } = splitIndexOptions(indexId);
	let rest = chunkingId;
	let flags = 0;
	const breadcrumbLess = withoutSuffix(rest, FLAG_SUFFIXES[0]);
	if (breadcrumbLess !== null) {
		rest = breadcrumbLess;
		flags += 1;
	}
	let context: string | null = null;
	for (const [suffix, label] of CONTEXT_SUFFIXES) {
		const contextLess = withoutSuffix(rest, suffix);
		if (contextLess !== null) {
			rest = contextLess;
			context = label;
			break;
		}
	}
	const rowsLess = withoutSuffix(rest, FLAG_SUFFIXES[1]);
	if (rowsLess !== null) {
		rest = rowsLess;
		flags += 1;
	}
	const match = CHUNKER_PREFIXES.find(
		({ prefix }) => rest === prefix || rest.startsWith(`${prefix}-`),
	);
	if (!match) return { text: indexId, hiddenParts: 0 };
	const values = rest.slice(match.prefix.length).split("-").filter(Boolean);
	const [firstValue, ...otherValues] = values;
	const text = [
		[chunkerInfo(match.chunker).label, firstValue].filter(Boolean).join(" "),
		context,
		...optionLabels,
	]
		.filter(Boolean)
		.join(" · ");
	return { text, hiddenParts: otherValues.length + flags };
}

/** The label as plain text, for a sentence or a text-only cell: "Semantic p95 · Contextual +2". */
export function indexLabelText(
	indexId: string,
	chunking?: ChunkingConfig | null,
	options?: IndexOptions,
): string {
	const { text, hiddenParts } = indexLabelOf(indexId, chunking, options);
	return hiddenParts > 0 ? `${text} +${hiddenParts}` : text;
}
