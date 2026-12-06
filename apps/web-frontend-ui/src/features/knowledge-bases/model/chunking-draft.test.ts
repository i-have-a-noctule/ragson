import { expect, test } from "vitest";
import { chunkerInfo, describeChunking, indexIdFor } from "./chunkers";
import {
	defaultDrafts,
	parameterValueOf,
	readChunkingDraft,
} from "./chunking-draft";

test("reads the default parameters of every chunker", () => {
	for (const chunker of [
		"whole_doc",
		"fixed_size",
		"recursive",
		"sentence",
		"markdown_headings",
		"semantic",
	] as const) {
		const draft = readChunkingDraft(chunker, defaultDrafts(chunker), false);
		expect(draft.ok).toBe(true);
		if (draft.ok) expect(draft.chunking.chunker).toBe(chunker);
	}
});

test("builds a typed config the index id can be derived from", () => {
	const draft = readChunkingDraft(
		"recursive",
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
		},
	});
	if (draft.ok) expect(indexIdFor(draft.chunking)).toBe("recursive-800-100");
});

test("names the first parameter out of bounds", () => {
	expect(
		readChunkingDraft(
			"fixed_size",
			{ chunk_size: "50", chunk_overlap: "10" },
			false,
		),
	).toEqual({
		ok: false,
		message: "Chunk size must be a whole number from 100 to 8,000.",
		invalidKey: "chunk_size",
	});
});

test("rejects an overlap as large as the window", () => {
	const draft = readChunkingDraft(
		"sentence",
		{ sentences_per_chunk: "3", sentence_overlap: "3" },
		false,
	);
	expect(draft.ok).toBe(false);
	if (!draft.ok) expect(draft.invalidKey).toBe("sentence_overlap");
});

test("gives the setting rail a number for empty or out-of-range drafts", () => {
	const [chunkSize] = chunkerInfo("recursive").parameters;
	if (!chunkSize) throw new Error("recursive has a chunk size");
	expect(parameterValueOf(chunkSize, "1500")).toBe(1500);
	expect(parameterValueOf(chunkSize, "")).toBe(chunkSize.defaultValue);
	expect(parameterValueOf(chunkSize, "abc")).toBe(chunkSize.defaultValue);
	expect(parameterValueOf(chunkSize, "99999")).toBe(chunkSize.max);
});

test("a breadcrumb gets its own index id and description", () => {
	const draft = readChunkingDraft(
		"recursive",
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
