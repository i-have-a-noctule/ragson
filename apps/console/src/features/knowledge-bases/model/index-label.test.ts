import { expect, test } from "vitest";
import { indexLabelOf, indexLabelText } from "./index-label";

test.each([
	["semantic-p95-buffer1-max2000-contextual", "Semantic p95 · Contextual", 2],
	["recursive-512-64", "Recursive split 512", 1],
	["fixed-size-1000-0-late", "Fixed size 1000 · Late chunking", 1],
	["sentence-window-3", "Sentence window 3", 0],
	["sentence-5-1-rows-breadcrumb", "Sentence groups 5", 3],
	["markdown-headings-200", "Markdown sections 200", 0],
	["parent-child-2000-400", "Parent-child 2000", 1],
	["whole-doc", "Whole document", 0],
	["default", "Default index", 0],
	["my-custom-index", "my-custom-index", 0],
])("%s reads %s with %i hidden parts", (indexId, text, hiddenParts) => {
	expect(indexLabelOf(indexId)).toEqual({ text, hiddenParts });
});

test("the plain text adds the count of hidden parts", () => {
	expect(indexLabelText("recursive-512-64-contextual")).toBe(
		"Recursive split 512 · Contextual +1",
	);
	expect(indexLabelText("whole-doc")).toBe("Whole document");
});

test("the default index reads by its chunking when the server sends it", () => {
	expect(
		indexLabelOf("default", {
			chunker: "recursive",
			chunk_size: 800,
			chunk_overlap: 100,
			chunk_context: "none",
			include_breadcrumb: false,
			tabular_strategy: "rows_as_text",
		}),
	).toEqual({ text: "Recursive split 800", hiddenParts: 2 });
});
