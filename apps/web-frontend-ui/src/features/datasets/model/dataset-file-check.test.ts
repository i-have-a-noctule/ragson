import { expect, test } from "vitest";

import { caseTemplateCsv, caseTemplateHref } from "./case-template";
import { checkDatasetFile, parseCsv } from "./dataset-file-check";

const messagesOf = (issues: { row: number | null; message: string }[]) =>
	issues.map((issue) => `${issue.row ?? "file"}: ${issue.message}`);

test("reads quoted cells with delimiters, quotes and line breaks", () => {
	expect(parseCsv('﻿a,b\r\n"one, two","say ""hi""\nagain"\n')).toEqual([
		["a", "b"],
		["one, two", 'say "hi"\nagain'],
	]);
});

test("detects a semicolon or tab delimiter from the header", () => {
	expect(parseCsv("question;expected_answer\nQ;A")).toEqual([
		["question", "expected_answer"],
		["Q", "A"],
	]);
	expect(parseCsv("question\texpected_answer\nQ\tA")[1]).toEqual(["Q", "A"]);
});

test("accepts the downloadable template with no issues", () => {
	const check = checkDatasetFile("template.csv", caseTemplateCsv());
	expect(check).toEqual({ caseCount: 3, errors: [], warnings: [] });
});

test("links to the same template text as a CSV data URL", () => {
	const href = caseTemplateHref();
	const prefix = "data:text/csv;charset=utf-8,";
	expect(href.startsWith(prefix)).toBe(true);
	expect(decodeURIComponent(href.slice(prefix.length))).toBe(caseTemplateCsv());
});

test("names each missing required column", () => {
	const check = checkDatasetFile("cases.csv", "question,answer\nQ,A\n");
	expect(messagesOf(check.errors)).toEqual([
		"1: Missing column: expected_answer.",
	]);
	expect(check.caseCount).toBe(0);
});

test("reports empty required cells by row and skips blank rows", () => {
	const check = checkDatasetFile(
		"cases.csv",
		"Question,Expected_Answer\nQ1,A1\n,\nQ3,\n",
	);
	expect(check.caseCount).toBe(2);
	expect(messagesOf(check.errors)).toEqual(["4: Expected answer is empty."]);
});

test("warns about unknown columns, categories and comma separated paths", () => {
	const check = checkDatasetFile(
		"cases.csv",
		'question,expected_answer,category,expected_source_paths,notes\nQ,A,billing,"a.md, b.md",x\n',
	);
	expect(check.errors).toEqual([]);
	expect(messagesOf(check.warnings)).toEqual([
		'1: Column "notes" is not used. Known columns: question, expected_answer, category, expected_source_paths, case_id.',
		'2: Category "billing" is not a known query type. It is kept as written.',
		"2: Source paths are separated by |, so this cell reads as one path.",
	]);
});

test("rejects repeated case ids and an empty file", () => {
	const repeated = checkDatasetFile(
		"cases.csv",
		"question,expected_answer,case_id\nQ1,A1,same\nQ2,A2,same\n",
	);
	expect(messagesOf(repeated.errors)).toEqual([
		'3: Case id "same" is used twice.',
	]);
	const empty = checkDatasetFile("cases.csv", "question,expected_answer\n");
	expect(messagesOf(empty.errors)).toEqual(["file: The file has no cases."]);
});

test("checks the cases of an exported JSON file", () => {
	const check = checkDatasetFile(
		"export.json",
		JSON.stringify({
			name: "Support",
			cases: [
				{ question: "Q1", expected_answer: "A1", expected_source_paths: [] },
				{ question: "Q2", expected_answer: "" },
			],
		}),
	);
	expect(check.caseCount).toBe(2);
	expect(messagesOf(check.errors)).toEqual(["2: Expected answer is empty."]);
});

test("explains a JSON file without cases and an unsupported file type", () => {
	expect(messagesOf(checkDatasetFile("a.json", "{").errors)).toEqual([
		"file: The file is not valid JSON.",
	]);
	expect(checkDatasetFile("a.json", '{"rows": []}').errors).toHaveLength(1);
	expect(messagesOf(checkDatasetFile("a.xlsx", "").errors)).toEqual([
		"file: Upload a .csv or .json file.",
	]);
});
