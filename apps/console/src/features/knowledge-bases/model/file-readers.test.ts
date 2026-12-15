import { expect, test } from "vitest";
import { fileReadersOf, pathsWithoutTextOf } from "./file-readers";
import type { DocumentParserInfo } from "./index-options";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

const asset = (
	path: string,
	format: DraftTreeEntry["format"],
	parsed = true,
): DraftTreeEntry => ({
	path,
	title: path,
	kind: "asset",
	format,
	parsed,
	characters: 10,
});

const DOCLING: DocumentParserInfo = {
	parser: "docling",
	label: "Docling",
	description: "Reads scans.",
	formats: ["pdf", "image", "docx", "pptx"],
	models: ["rapidocr", "easyocr"],
	is_paid: false,
	unavailable_reason: null,
};

const FILES = [
	asset("guide.md", "markdown"),
	asset("notes.txt", "text"),
	asset("contract.pdf", "pdf"),
	asset("scan.pdf", "pdf", false),
	asset("plan.png", "image", false),
	asset("rates.xlsx", "xlsx"),
];

test("the text layer names its library and what it skips", () => {
	const readers = fileReadersOf(FILES, undefined);
	expect(readers.map(({ files, reader }) => [files, reader])).toEqual([
		["2 Markdown or text files", "No parser"],
		["2 PDFs", "anydoc"],
		["1 image", "Skipped"],
		["1 spreadsheet", "anydoc"],
	]);
	expect(readers[1].detail).toMatch(/^1 without text/);
});

test("a parser reads only its formats, and never a spreadsheet", () => {
	expect(
		fileReadersOf(FILES, DOCLING).map(({ reader, parser }) => [reader, parser]),
	).toEqual([
		["No parser", null],
		["Docling", "docling"],
		["Docling", "docling"],
		["anydoc", null],
	]);
});

test("an imported bundle counts its concepts as the files", () => {
	const concept: DraftTreeEntry = {
		path: "customers/renewals.md",
		title: "Renewals",
		kind: "concept",
		parsed: true,
		characters: 10,
	};
	expect(fileReadersOf([concept], undefined)).toMatchObject([
		{ kind: "text", files: "1 Markdown or text file", reader: "No parser" },
	]);
});

test("lists the uploads that the text layer found no text in", () => {
	expect([...pathsWithoutTextOf(FILES)]).toEqual(["scan.pdf", "plan.png"]);
});
