import { expect, test } from "vitest";
import {
	cuttingSummary,
	describeEmbeddingWork,
	indexAgentPrompt,
} from "./index-build-steps";
import { DEFAULT_INDEX_OPTIONS } from "./index-options";

test("step 1 reads as its strategy, its settings and its own parser", () => {
	expect(
		cuttingSummary(
			"Recursive split",
			"1,000 characters, 200 overlap",
			DEFAULT_INDEX_OPTIONS,
		),
	).toBe("Recursive split · 1,000 characters, 200 overlap");
	expect(
		cuttingSummary("Whole document", "", {
			...DEFAULT_INDEX_OPTIONS,
			parser: "docling",
			parser_model: "easyocr",
		}),
	).toBe("Whole document · read by Docling, easyocr");
});

test("the embedding work names a shorter vector size before the chunks", () => {
	expect(describeEmbeddingWork(DEFAULT_INDEX_OPTIONS, "12 chunks")).toBe(
		"12 chunks",
	);
	expect(
		describeEmbeddingWork(
			{ ...DEFAULT_INDEX_OPTIONS, embedding_dimensions: 512 },
			"12 chunks",
		),
	).toBe("Cut to 512 · 12 chunks");
});

test("the coding agent builds the index of the chosen knowledge base", () => {
	const prompt = indexAgentPrompt("Demo KB - Acme Corp");
	expect(prompt).toContain("(its build-index action)");
	expect(prompt).toContain("- Knowledge base: Demo KB - Acme Corp");
	expect(prompt).toContain("- The vector store");
});
