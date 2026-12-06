import { formatInt } from "@/shared/lib/format";
import { type ChunkingParameter, chunkerInfo } from "./chunkers";
import type { ChunkerName, ChunkingConfig } from "./knowledge-base-types";

export type ChunkingDraft =
	| { ok: true; chunking: ChunkingConfig }
	| { ok: false; message: string; invalidKey: string | null };

export type ParameterDrafts = Record<string, string>;

const OVERLAP_TOO_LARGE_MESSAGE =
	"The overlap must be smaller than the chunk it overlaps.";

export const defaultDrafts = (chunker: ChunkerName): ParameterDrafts =>
	Object.fromEntries(
		chunkerInfo(chunker).parameters.map((parameter) => [
			parameter.key,
			String(parameter.defaultValue),
		]),
	);

// The rail and the stepper need a number while the typed draft is empty or out of bounds.
export function parameterValueOf(
	parameter: ChunkingParameter,
	draft: string | undefined,
): number {
	const typedValue = Number(draft);
	if (!draft?.trim() || !Number.isFinite(typedValue)) {
		return parameter.defaultValue;
	}
	return Math.min(
		parameter.max,
		Math.max(parameter.min, Math.round(typedValue)),
	);
}

function readParameter(
	parameter: ChunkingParameter,
	draft: string | undefined,
): number | null {
	const parameterValue = Number(draft);
	const isWithinBounds =
		Number.isInteger(parameterValue) &&
		parameterValue >= parameter.min &&
		parameterValue <= parameter.max;
	return isWithinBounds ? parameterValue : null;
}

function configFor(
	chunker: ChunkerName,
	values: Record<string, number>,
	includeBreadcrumb: boolean,
): ChunkingConfig {
	switch (chunker) {
		case "whole_doc":
			return { chunker, include_breadcrumb: includeBreadcrumb };
		case "fixed_size":
		case "recursive":
			return {
				chunker,
				chunk_size: values.chunk_size,
				chunk_overlap: values.chunk_overlap,
				include_breadcrumb: includeBreadcrumb,
			};
		case "sentence":
			return {
				chunker,
				sentences_per_chunk: values.sentences_per_chunk,
				sentence_overlap: values.sentence_overlap,
				include_breadcrumb: includeBreadcrumb,
			};
		case "markdown_headings":
			return {
				chunker,
				min_section_characters: values.min_section_characters,
				include_breadcrumb: includeBreadcrumb,
			};
		case "semantic":
			return {
				chunker,
				breakpoint_percentile: values.breakpoint_percentile,
				sentence_buffer_size: values.sentence_buffer_size,
				max_chunk_characters: values.max_chunk_characters,
				include_breadcrumb: includeBreadcrumb,
			};
	}
}

export function readChunkingDraft(
	chunker: ChunkerName,
	drafts: ParameterDrafts,
	includeBreadcrumb: boolean,
): ChunkingDraft {
	const parameterValues: Record<string, number> = {};
	for (const parameter of chunkerInfo(chunker).parameters) {
		const parameterValue = readParameter(parameter, drafts[parameter.key]);
		if (parameterValue === null) {
			const message = `${parameter.label} must be a whole number from ${formatInt(parameter.min)} to ${formatInt(parameter.max)}.`;
			return { ok: false, message, invalidKey: parameter.key };
		}
		parameterValues[parameter.key] = parameterValue;
	}
	const overlapKey =
		chunker === "sentence" ? "sentence_overlap" : "chunk_overlap";
	const windowKey =
		chunker === "sentence" ? "sentences_per_chunk" : "chunk_size";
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
	return {
		ok: true,
		chunking: configFor(chunker, parameterValues, includeBreadcrumb),
	};
}
