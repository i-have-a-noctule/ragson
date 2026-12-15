import { expect, test } from "vitest";

import {
	checkUploadSelection,
	fileSizeLabel,
	MAX_FILE_BYTES,
	MAX_FILES,
	uploadedPathOf,
	uploadFormData,
} from "./upload-limits";

const fileOf = (name: string, size = 10) =>
	new File([new Uint8Array(size)], name);

test("a supported selection passes", () => {
	expect(
		checkUploadSelection([fileOf("handbook.docx"), fileOf("notes.MD")]),
	).toEqual({ ok: true });
});

test.each([
	[[], "Add at least one document."],
	[[fileOf("archive.zip")], "archive.zip is not a supported format."],
	[[fileOf("README")], "README is not a supported format."],
])("an invalid selection explains why", (files, message) => {
	expect(checkUploadSelection(files)).toEqual({ ok: false, message });
});

test("too many files are rejected", () => {
	const files = Array.from({ length: MAX_FILES + 1 }, (_, position) =>
		fileOf(`file-${position}.txt`),
	);
	expect(checkUploadSelection(files).ok).toBe(false);
});

test("oversized files are rejected", () => {
	const check = checkUploadSelection([fileOf("big.pdf", MAX_FILE_BYTES + 1)]);
	expect(check).toEqual({
		ok: false,
		message: "big.pdf is larger than 25.0 MB.",
	});
});

test("file sizes read in KB below a megabyte", () => {
	expect(fileSizeLabel(10)).toBe("1 KB");
	expect(fileSizeLabel(2048)).toBe("2 KB");
	expect(fileSizeLabel(3 * 1024 * 1024)).toBe("3.0 MB");
});

test("the multipart body carries the title only when it is set", () => {
	const files = [fileOf("a.md"), fileOf("b.txt")];
	expect(uploadFormData("Handbook", files).get("title")).toBe("Handbook");
	expect(uploadFormData(null, files).has("title")).toBe(false);
	expect(uploadFormData(null, files).getAll("files")).toHaveLength(2);
});

test("the form data carries the agent model as two fields, only when one is chosen", () => {
	const files = [fileOf("a.md")];
	const form = uploadFormData("Handbook", files, "agentic", {
		connection_id: "env:openrouter",
		model: "openai/gpt-6-luna",
	});
	expect(form.get("llm_connection_id")).toBe("env:openrouter");
	expect(form.get("llm_model")).toBe("openai/gpt-6-luna");
	const withoutModel = uploadFormData("Handbook", files, "agentic");
	expect(withoutModel.has("llm_connection_id")).toBe(false);
	expect(withoutModel.has("llm_model")).toBe(false);
});

test.each([
	["prices.csv.md", "prices.csv"],
	["guides/setup.md.md", "guides/setup.md"],
	["SCAN.PDF.md", "SCAN.PDF"],
	["customers/renewals.md", "customers/renewals.md"],
	["notes/release-1.2.md", "notes/release-1.2.md"],
])("%s shows as %s", (conceptPath, shownPath) => {
	expect(uploadedPathOf(conceptPath)).toBe(shownPath);
});
