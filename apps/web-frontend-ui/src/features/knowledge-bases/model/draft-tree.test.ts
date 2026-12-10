import { expect, test } from "vitest";

import {
	bundleFileCounts,
	draftTreeOf,
	openingBundlePath,
	shownBundlePath,
} from "./draft-tree";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

const entry = (path: string): DraftTreeEntry => ({
	path,
	kind: path.endsWith("index.md") ? "index" : "asset",
	title: path,
	parsed: true,
	characters: 10,
});

test("entries nest into folders listed before files", () => {
	const tree = draftTreeOf([
		entry("log.md"),
		entry("leave/annual-leave.md"),
		entry("index.md"),
		entry("leave/index.md"),
		entry("leave/sick/index.md"),
	]);
	expect(tree.map((node) => node.name)).toEqual([
		"leave",
		"index.md",
		"log.md",
	]);
	const leave = tree[0];
	expect(leave.kind).toBe("folder");
	if (leave.kind !== "folder") return;
	expect(leave.path).toBe("leave");
	expect(leave.fileCount).toBe(3);
	expect(leave.children.map((node) => node.name)).toEqual([
		"sick",
		"annual-leave.md",
		"index.md",
	]);
});

test("an empty draft has an empty tree", () => {
	expect(draftTreeOf([])).toEqual([]);
});

test("the chosen file is shown while the bundle lists it", () => {
	const entries = [entry("index.md"), entry("leave/annual-leave.md")];
	expect(shownBundlePath(entries, "leave/annual-leave.md")).toBe(
		"leave/annual-leave.md",
	);
});

test("a file missing from the bundle falls back to the first entry", () => {
	expect(shownBundlePath([entry("leave/index.md")], "index.md")).toBe(
		"leave/index.md",
	);
	expect(shownBundlePath([], "index.md")).toBeNull();
});

const entryOf = (
	path: string,
	kind: DraftTreeEntry["kind"],
): DraftTreeEntry => ({
	path,
	kind,
	title: path,
	parsed: true,
	characters: 10,
});

const uploaded = [
	entryOf("index.md", "index"),
	entryOf("log.md", "log"),
	entryOf("policies/travel.pdf", "asset"),
	entryOf("policies/travel.pdf.md", "concept"),
	entryOf("handbook.docx", "asset"),
	entryOf("handbook.docx.md", "concept"),
];

test("opens on the first uploaded file, else on the root index", () => {
	expect(openingBundlePath(uploaded)).toBe("handbook.docx");
	expect(openingBundlePath([entryOf("index.md", "index")])).toBe("index.md");
});

test("counts uploaded documents apart from generated files", () => {
	expect(bundleFileCounts(uploaded)).toEqual({
		total: 6,
		documents: 2,
		generated: 4,
	});
	expect(
		bundleFileCounts([
			entryOf("index.md", "index"),
			entryOf("leave/annual-leave.md", "concept"),
		]),
	).toEqual({ total: 2, documents: 1, generated: 1 });
});
