import { expect, test } from "vitest";
import { describeChunking, indexIdFor } from "./chunkers";
import {
	type ChunkerParameters,
	chunkerParametersOf,
	parameterValueOf,
	readChunkingDraft,
} from "./chunking-draft";
import type {
	ChunkerCatalog,
	ChunkerName,
	ChunkingParameterSpec,
} from "./knowledge-base-types";

const spec = (
	name: string,
	title: string,
	minimum: number,
	maximum: number,
	defaultValue: number,
): ChunkingParameterSpec => ({
	name,
	title,
	description: "",
	type: "integer",
	default: defaultValue,
	minimum,
	maximum,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "",
	sources: [],
	options: [],
});

const characterWindow: ChunkerParameters = [
	spec("chunk_size", "Chunk size", 100, 8000, 1000),
	spec("chunk_overlap", "Overlap", 0, 7999, 200),
];

const CATALOGS: ChunkerCatalog[] = [
	{ chunker: "recursive", parameters: [...characterWindow] },
	{ chunker: "fixed_size", parameters: [...characterWindow] },
	{
		chunker: "sentence",
		parameters: [
			spec("sentences_per_chunk", "Sentences per chunk", 1, 50, 5),
			spec("sentence_overlap", "Sentence overlap", 0, 49, 1),
		],
	},
	{
		chunker: "markdown_headings",
		parameters: [
			spec("min_section_characters", "Minimum section size", 0, 4000, 200),
		],
	},
	{
		chunker: "semantic",
		parameters: [
			spec("breakpoint_percentile", "Breakpoint percentile", 50, 99, 95),
			spec("sentence_buffer_size", "Sentence buffer", 0, 5, 1),
			spec("max_chunk_characters", "Maximum chunk size", 100, 8000, 2000),
		],
	},
	{ chunker: "whole_doc", parameters: [] },
];

const parametersOf = (chunker: ChunkerName) =>
	chunkerParametersOf(CATALOGS, chunker);

test("reads the default parameters of every chunker", () => {
	for (const catalog of CATALOGS) {
		const draft = readChunkingDraft(
			catalog.chunker,
			parametersOf(catalog.chunker),
			{},
			false,
		);
		expect(draft.ok).toBe(true);
		if (draft.ok) expect(draft.chunking.chunker).toBe(catalog.chunker);
	}
});

test("waits for the parameters before it builds a config", () => {
	expect(readChunkingDraft("recursive", undefined, {}, false)).toMatchObject({
		ok: false,
		invalidKey: null,
	});
});

test("builds a typed config the index id can be derived from", () => {
	const draft = readChunkingDraft(
		"recursive",
		parametersOf("recursive"),
		{ chunk_size: "800", chunk_overlap: "100" },
		false,
	);
	expect(draft).toEqual({
		ok: true,
		chunking: {
			chunker: "recursive",
			chunk_size: 800,
			chunk_overlap: 100,
			include_breadcrumb: false,
			tabular_strategy: "table_profiles",
		},
	});
	if (draft.ok) expect(indexIdFor(draft.chunking)).toBe("recursive-800-100");
});

test("names the first parameter out of bounds", () => {
	expect(
		readChunkingDraft(
			"fixed_size",
			parametersOf("fixed_size"),
			{ chunk_size: "50", chunk_overlap: "10" },
			false,
		),
	).toEqual({
		ok: false,
		message: "Chunk size must be a whole number from 100 to 8,000.",
		invalidKey: "chunk_size",
	});
	expect(
		readChunkingDraft(
			"recursive",
			parametersOf("recursive"),
			{ chunk_size: "" },
			false,
		),
	).toMatchObject({ ok: false, invalidKey: "chunk_size" });
});

test("rejects an overlap as large as the window", () => {
	const draft = readChunkingDraft(
		"sentence",
		parametersOf("sentence"),
		{ sentences_per_chunk: "3", sentence_overlap: "3" },
		false,
	);
	expect(draft.ok).toBe(false);
	if (!draft.ok) expect(draft.invalidKey).toBe("sentence_overlap");
});

test("gives the setting rail a number for empty or out-of-range drafts", () => {
	const [chunkSize] = characterWindow;
	if (!chunkSize) throw new Error("the character window has a chunk size");
	expect(parameterValueOf(chunkSize, "1500")).toBe(1500);
	expect(parameterValueOf(chunkSize, "")).toBe(1000);
	expect(parameterValueOf(chunkSize, "abc")).toBe(1000);
	expect(parameterValueOf(chunkSize, "99999")).toBe(8000);
});

test("a breadcrumb gets its own index id and description", () => {
	const draft = readChunkingDraft(
		"recursive",
		parametersOf("recursive"),
		{ chunk_size: "1000", chunk_overlap: "200" },
		true,
	);
	if (!draft.ok) throw new Error("the recursive draft is valid");
	expect(draft.chunking.include_breadcrumb).toBe(true);
	expect(indexIdFor(draft.chunking)).toBe("recursive-1000-200-breadcrumb");
	expect(describeChunking(draft.chunking)).toBe(
		"Recursive split, 1,000 characters, 200 overlap, with breadcrumbs",
	);
});

test("rows as text gets its own index id, before the breadcrumb", () => {
	const draft = readChunkingDraft(
		"recursive",
		parametersOf("recursive"),
		{ chunk_size: "1000", chunk_overlap: "200" },
		true,
		"rows_as_text",
	);
	if (!draft.ok) throw new Error("the recursive draft is valid");
	expect(draft.chunking.tabular_strategy).toBe("rows_as_text");
	expect(indexIdFor(draft.chunking)).toBe("recursive-1000-200-rows-breadcrumb");
});
