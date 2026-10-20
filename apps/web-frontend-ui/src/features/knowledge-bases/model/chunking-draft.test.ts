import { expect, test } from "vitest";
import { indexIdFor } from "./chunkers";
import { defaultDrafts, readChunkingDraft } from "./chunking-draft";

test("reads the default parameters of every chunker", () => {
	for (const chunker of [
		"whole_doc",
		"fixed_size",
		"recursive",
		"sentence",
		"markdown_headings",
		"semantic",
	] as const) {
		const draft = readChunkingDraft(chunker, defaultDrafts(chunker));
		expect(draft.ok).toBe(true);
		if (draft.ok) expect(draft.chunking.chunker).toBe(chunker);
	}
});

test("builds a typed config the index id can be derived from", () => {
	const draft = readChunkingDraft("recursive", {
		chunk_size: "800",
		chunk_overlap: "100",
	});
	expect(draft).toEqual({
		ok: true,
		chunking: { chunker: "recursive", chunk_size: 800, chunk_overlap: 100 },
	});
	if (draft.ok) expect(indexIdFor(draft.chunking)).toBe("recursive-800-100");
});

test("names the first parameter out of bounds", () => {
	expect(
		readChunkingDraft("fixed_size", { chunk_size: "50", chunk_overlap: "10" }),
	).toEqual({
		ok: false,
		message: "Chunk size must be a whole number from 100 to 8,000.",
		invalidKey: "chunk_size",
	});
});

test("rejects an overlap as large as the window", () => {
	const draft = readChunkingDraft("sentence", {
		sentences_per_chunk: "3",
		sentence_overlap: "3",
	});
	expect(draft.ok).toBe(false);
	if (!draft.ok) expect(draft.invalidKey).toBe("sentence_overlap");
});
