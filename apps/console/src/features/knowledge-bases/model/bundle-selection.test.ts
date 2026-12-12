import { expect, test } from "vitest";

import {
	bundleFormData,
	bundleSelectionLabel,
	checkBundleSelection,
	MAX_BUNDLE_BYTES,
} from "./bundle-selection";

function fileAt(path: string, size = 10): File {
	const file = new File([new Uint8Array(size)], path.split("/").pop() ?? path);
	Object.defineProperty(file, "webkitRelativePath", { value: path });
	return file;
}

test("one zip file is an archive selection", () => {
	expect(checkBundleSelection([fileAt("wiki.zip")])).toEqual({
		ok: true,
		kind: "archive",
	});
});

test("a folder needs an index.md at its root", () => {
	expect(
		checkBundleSelection([fileAt("wiki/index.md"), fileAt("wiki/a/b.md")]),
	).toEqual({ ok: true, kind: "folder" });
	expect(checkBundleSelection([fileAt("wiki/a/index.md")]).ok).toBe(false);
});

test.each([
	[[], "Add a .zip file or choose a folder."],
	[[fileAt("a.zip"), fileAt("b.zip")], "Upload one .zip file on its own."],
])("an invalid selection explains why", (files, message) => {
	expect(checkBundleSelection(files)).toEqual({ ok: false, message });
});

test("oversized bundles are rejected", () => {
	expect(
		checkBundleSelection([fileAt("wiki.zip", MAX_BUNDLE_BYTES + 1)]).ok,
	).toBe(false);
});

test("folder uploads send each relative path next to its file", () => {
	const form = bundleFormData("Wiki", [
		fileAt("wiki/index.md"),
		fileAt("wiki/a/b.md"),
	]);
	expect(form.get("title")).toBe("Wiki");
	expect(form.getAll("relative_paths")).toEqual([
		"wiki/index.md",
		"wiki/a/b.md",
	]);
	expect(form.getAll("files")).toHaveLength(2);
});

test("the selection label names the archive or the folder", () => {
	expect(bundleSelectionLabel([fileAt("wiki.zip")])).toBe("wiki.zip");
	expect(
		bundleSelectionLabel([fileAt("wiki/index.md"), fileAt("wiki/b.md")]),
	).toBe("wiki, 2 files");
});
