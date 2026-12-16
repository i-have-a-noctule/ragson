import { describe, expect, it } from "vitest";
import {
	describeParserWork,
	type PageCount,
	pageCountOfFiles,
	parserReadiness,
	readsNoFile,
} from "./document-parser";
import type { DocumentParserInfo } from "./index-options";

const MISTRAL: DocumentParserInfo = {
	parser: "mistral_ocr",
	label: "Mistral OCR",
	description: "",
	formats: ["pdf", "image"],
	models: ["mistral-ocr-latest"],
	is_paid: true,
	unavailable_reason: null,
};
const DOCLING: DocumentParserInfo = {
	...MISTRAL,
	parser: "docling",
	label: "Docling",
	is_paid: false,
};
const counted = (
	pages: number,
	{ files = 2, cachedPages = 0 } = {},
): PageCount => ({ status: "counted", files, pages, cachedPages });

describe("the work of a parser", () => {
	it("says the paid pages and the files", () => {
		expect(describeParserWork(MISTRAL, counted(128))).toBe(
			"128 paid pages · 2 files",
		);
		expect(describeParserWork(MISTRAL, counted(1, { files: 1 }))).toBe(
			"1 paid page · 1 file",
		);
		expect(describeParserWork(MISTRAL, counted(8, { cachedPages: 12 }))).toBe(
			"8 paid pages, 12 already read · 2 files",
		);
	});

	it("is free when every page is already read, and for a local parser", () => {
		expect(describeParserWork(MISTRAL, counted(0, { cachedPages: 12 }))).toBe(
			"Free, already read · 2 files",
		);
		expect(describeParserWork(DOCLING, { status: "counting" })).toBe("Free");
	});

	it("counts only the formats the parser reads", () => {
		expect(
			pageCountOfFiles(
				[
					{ file_name: "a.pdf", format: "pdf", pages: 3 },
					{ file_name: "b.docx", format: "docx", pages: null },
					{ file_name: "c.png", format: "image", pages: 1 },
				],
				MISTRAL,
			),
		).toEqual(counted(4));
	});
});

describe("the parser of a step", () => {
	const ready = (parser: DocumentParserInfo, count?: PageCount) =>
		parserReadiness({ parser: parser.parser }, parser, count);

	it("knows when the files need no parser", () => {
		expect(readsNoFile(counted(0, { files: 0 }))).toBe(true);
		expect(readsNoFile(counted(4))).toBe(false);
		expect(readsNoFile({ status: "counting" })).toBe(false);
	});

	it("waits until a paid parser shows its pages", () => {
		expect(ready(MISTRAL, { status: "counting" }).ready).toBe(false);
		expect(ready(MISTRAL, { status: "failed" }).ready).toBe(false);
		expect(ready(MISTRAL, counted(4)).ready).toBe(true);
	});

	it("does not wait for a free parser", () => {
		expect(ready(DOCLING, { status: "counting" }).ready).toBe(true);
		expect(parserReadiness({ parser: null }, undefined, undefined).ready).toBe(
			true,
		);
	});

	it("refuses a parser with nothing to read or no connection", () => {
		expect(ready(DOCLING, counted(0, { files: 0 })).ready).toBe(false);
		expect(
			ready({ ...DOCLING, unavailable_reason: "Connect Docling in Models." }),
		).toEqual({ ready: false, reason: "Connect Docling in Models." });
	});
});
