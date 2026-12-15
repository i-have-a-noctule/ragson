import { expect, test } from "vitest";
import {
	explorerDocumentsOf,
	foldersOf,
	steppedPath,
	treeOrderOf,
} from "./chunk-explorer";
import { draftTreeOf } from "./draft-tree";

const outline = [
	{
		concept_path: "runbooks/deploy.md",
		title: "Deploy",
		characters: 900,
		chunks: 2,
		reads_knowledge_base_parse: false,
	},
	{
		concept_path: "faq.md",
		title: "FAQ",
		characters: 300,
		chunks: 1,
		reads_knowledge_base_parse: false,
	},
	{
		concept_path: "policies/refunds.md",
		title: "Refunds",
		characters: 1200,
		chunks: null,
		reads_knowledge_base_parse: false,
	},
];

test("reads the outline as explorer documents", () => {
	expect(explorerDocumentsOf(outline)[2]).toEqual({
		path: "policies/refunds.md",
		title: "Refunds",
		characters: 1200,
		chunks: null,
	});
});

test("walks the documents in the order of the tree: folders first, by name", () => {
	const paths = treeOrderOf(draftTreeOf(explorerDocumentsOf(outline)));
	expect(paths).toEqual([
		"policies/refunds.md",
		"runbooks/deploy.md",
		"faq.md",
	]);
});

test("steps to the next or previous document and stops at either end", () => {
	const paths = ["a.md", "b.md", "c.md"];
	expect(steppedPath(paths, "b.md", 1)).toBe("c.md");
	expect(steppedPath(paths, "b.md", -1)).toBe("a.md");
	expect(steppedPath(paths, "c.md", 1)).toBeNull();
	expect(steppedPath(paths, "a.md", -1)).toBeNull();
	expect(steppedPath(paths, null, 1)).toBe("a.md");
	expect(steppedPath([], null, 1)).toBeNull();
});

test("lists the folders that hold a path", () => {
	expect(foldersOf("a/b/c.md")).toEqual(["a", "a/b"]);
	expect(foldersOf("c.md")).toEqual([]);
});
