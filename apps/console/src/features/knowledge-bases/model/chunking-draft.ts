import { formatInt } from "@/shared/lib/format";
import type { TabularStrategy } from "./knowledge-base-draft-types";
import type {
	ChunkContextMode,
	ChunkerCatalog,
	ChunkerName,
	ChunkingConfig,
	ChunkingParameterSpec,
} from "./knowledge-base-types";
import { DEFAULT_TABULAR_STRATEGY } from "./tabular-strategy";

export type ChunkingDraft =
	| { ok: true; chunking: ChunkingConfig }
	| { ok: false; message: string; invalidKey: string | null };

export type ParameterDrafts = Record<string, string>;

/** The settings every chunker takes: the breadcrumb, the table strategy and the search context. */
type SharedChunking = Pick<
	ChunkingConfig,
	"include_breadcrumb" | "tabular_strategy" | "chunk_context"
>;
export type ChunkerParameters = readonly ChunkingParameterSpec[];

const OVERLAP_TOO_LARGE_MESSAGE =
	"The overlap must be smaller than the chunk it overlaps.";
const CHILD_TOO_LARGE_MESSAGE =
	"The child chunk must be smaller than its parent.";
const PARAMETERS_LOADING_MESSAGE =
	"The chunking parameters are still loading from the server.";

export interface ParameterBounds {
	minimum: number;
	maximum: number;
}

export const boundsOf = (spec: ChunkingParameterSpec): ParameterBounds => ({
	minimum: spec.minimum ?? 0,
	maximum: spec.maximum ?? Number.MAX_SAFE_INTEGER,
});

export const defaultValueOf = (spec: ChunkingParameterSpec) =>
	Number(spec.default);

// A parameter the user has not typed keeps the server default.
export const draftOf = (spec: ChunkingParameterSpec, drafts: ParameterDrafts) =>
	drafts[spec.name] ?? String(defaultValueOf(spec));

export const chunkerParametersOf = (
	catalogs: readonly ChunkerCatalog[] | undefined,
	chunker: ChunkerName,
): ChunkerParameters | undefined =>
	catalogs?.find((catalog) => catalog.chunker === chunker)?.parameters;

// The rail and the stepper need a number while the typed draft is empty or out of bounds.
export function parameterValueOf(
	spec: ChunkingParameterSpec,
	draft: string | undefined,
): number {
	const typedValue = Number(draft);
	if (!draft?.trim() || !Number.isFinite(typedValue)) {
		return defaultValueOf(spec);
	}
	const { minimum, maximum } = boundsOf(spec);
	return Math.min(maximum, Math.max(minimum, Math.round(typedValue)));
}

function readParameter(
	spec: ChunkingParameterSpec,
	draft: string,
): number | null {
	const parameterValue = Number(draft);
	const { minimum, maximum } = boundsOf(spec);
	const isWithinBounds =
		draft.trim() !== "" &&
		Number.isInteger(parameterValue) &&
		parameterValue >= minimum &&
		parameterValue <= maximum;
	return isWithinBounds ? parameterValue : null;
}

function configFor(
	chunker: ChunkerName,
	values: Record<string, number>,
	shared: SharedChunking,
): ChunkingConfig {
	switch (chunker) {
		case "whole_doc":
			return { chunker, ...shared };
		case "fixed_size":
		case "recursive":
			return {
				chunker,
				chunk_size: values.chunk_size,
				chunk_overlap: values.chunk_overlap,
				...shared,
			};
		case "sentence":
			return {
				chunker,
				sentences_per_chunk: values.sentences_per_chunk,
				sentence_overlap: values.sentence_overlap,
				...shared,
			};
		case "markdown_headings":
			return {
				chunker,
				min_section_characters: values.min_section_characters,
				...shared,
			};
		case "semantic":
			return {
				chunker,
				breakpoint_percentile: values.breakpoint_percentile,
				sentence_buffer_size: values.sentence_buffer_size,
				max_chunk_characters: values.max_chunk_characters,
				...shared,
			};
		case "parent_child":
			return {
				chunker,
				parent_chunk_characters: values.parent_chunk_characters,
				child_chunk_characters: values.child_chunk_characters,
				...shared,
			};
		case "sentence_window":
			return {
				chunker,
				window_sentences: values.window_sentences,
				...shared,
			};
	}
}

export function readChunkingDraft(
	chunker: ChunkerName,
	parameters: ChunkerParameters | undefined,
	drafts: ParameterDrafts,
	includeBreadcrumb: boolean,
	tabularStrategy: TabularStrategy = DEFAULT_TABULAR_STRATEGY,
	chunkContext: ChunkContextMode = "none",
): ChunkingDraft {
	if (!parameters) {
		return { ok: false, message: PARAMETERS_LOADING_MESSAGE, invalidKey: null };
	}
	const parameterValues: Record<string, number> = {};
	for (const spec of parameters) {
		const parameterValue = readParameter(spec, draftOf(spec, drafts));
		if (parameterValue === null) {
			const { minimum, maximum } = boundsOf(spec);
			const message = `${spec.title} must be a whole number from ${formatInt(minimum)} to ${formatInt(maximum)}.`;
			return { ok: false, message, invalidKey: spec.name };
		}
		parameterValues[spec.name] = parameterValue;
	}
	const countsSentences = chunker === "sentence";
	const overlapKey = countsSentences ? "sentence_overlap" : "chunk_overlap";
	const windowKey = countsSentences ? "sentences_per_chunk" : "chunk_size";
	const isOverlapTooLarge =
		overlapKey in parameterValues &&
		parameterValues[overlapKey] >= parameterValues[windowKey];
	if (isOverlapTooLarge) {
		return {
			ok: false,
			message: OVERLAP_TOO_LARGE_MESSAGE,
			invalidKey: overlapKey,
		};
	}
	const isChildTooLarge =
		chunker === "parent_child" &&
		parameterValues.child_chunk_characters >=
			parameterValues.parent_chunk_characters;
	if (isChildTooLarge) {
		return {
			ok: false,
			message: CHILD_TOO_LARGE_MESSAGE,
			invalidKey: "child_chunk_characters",
		};
	}
	return {
		ok: true,
		chunking: configFor(chunker, parameterValues, {
			include_breadcrumb: includeBreadcrumb,
			tabular_strategy: tabularStrategy,
			chunk_context: chunkContext,
		}),
	};
}
