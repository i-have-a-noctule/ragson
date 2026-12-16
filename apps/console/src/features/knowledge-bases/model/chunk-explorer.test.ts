import { expect, test } from "vitest";
import {
	chunkAtLine,
	chunksUnder,
	countsAreDeferred,
	documentsMatching,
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

test("finds documents by their folder or their title, in any case", () => {
	const documents = explorerDocumentsOf(outline);
	const found = (text: string) =>
		documentsMatching(documents, text).map(({ path }) => path);
	expect(found(" POLICIES ")).toEqual(["policies/refunds.md"]);
	expect(found("deploy")).toEqual(["runbooks/deploy.md"]);
	expect(found("nothing")).toEqual([]);
});

test("adds the chunks of a folder, unless one document is not counted yet", () => {
	const counted = explorerDocumentsOf(outline.slice(0, 2));
	expect(chunksUnder(draftTreeOf(counted))).toBe(3);
	expect(chunksUnder(draftTreeOf(explorerDocumentsOf(outline)))).toBeNull();
});

test("the current chunk is the last one that starts above the reading line", () => {
	expect(chunkAtLine([0, 400, 900], 48)).toBe(0);
	expect(chunkAtLine([0, 400, 900], 400)).toBe(1);
	expect(chunkAtLine([0, 400, 900], 2000)).toBe(2);
});

test("only semantic chunking leaves the totals to the build", () => {
	expect(countsAreDeferred("semantic")).toBe(true);
	expect(countsAreDeferred("recursive")).toBe(false);
});
