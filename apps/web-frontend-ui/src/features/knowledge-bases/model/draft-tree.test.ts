import { expect, test } from "vitest";

import { draftTreeOf, shownBundlePath } from "./draft-tree";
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
