import { expect, test } from "vitest";

import {
	casesInCategory,
	categoriesOf,
	formatSourcePaths,
	parseDatasetFile,
	parseSourcePaths,
	withKnowledgeBaseAssignment,
} from "./dataset-cases";
import type { DatasetCase } from "./dataset-types";

const datasetCase = (caseId: string, category: string | null): DatasetCase => ({
	case_id: caseId,
	question: "Q",
	expected_answer: "A",
	category,
	expected_source_paths: [],
});

test("lists categories once, sorted, without empty ones", () => {
	const cases = [
		datasetCase("1", "pricing"),
		datasetCase("2", null),
		datasetCase("3", "hr"),
		datasetCase("4", "pricing"),
	];
	expect(categoriesOf(cases)).toEqual(["hr", "pricing"]);
	expect(casesInCategory(cases, "pricing").map((item) => item.case_id)).toEqual(
		["1", "4"],
	);
	expect(casesInCategory(cases, null)).toHaveLength(4);
});

test("splits source paths on new lines and commas", () => {
	expect(parseSourcePaths("a.md, b.md\n\n c.md ")).toEqual([
		"a.md",
		"b.md",
		"c.md",
	]);
	expect(formatSourcePaths(["a.md", "b.md"])).toBe("a.md\nb.md");
});

test("adds or removes one knowledge base", () => {
	expect(withKnowledgeBaseAssignment(["docs"], "wiki", true)).toEqual([
		"docs",
		"wiki",
	]);
	expect(withKnowledgeBaseAssignment(["docs", "wiki"], "docs", false)).toEqual([
		"wiki",
	]);
});

test("reads an exported dataset and fills optional fields", () => {
	const read = parseDatasetFile(
		JSON.stringify({
			name: "Support",
			cases: [{ question: "Q", expected_answer: "A" }],
		}),
	);
	expect(read).toEqual({
		ok: true,
		datasetFile: {
			name: "Support",
			description: "",
			knowledge_base_ids: [],
			cases: [
				{ question: "Q", expected_answer: "A", expected_source_paths: [] },
			],
		},
	});
});

test("rejects files that are not a dataset", () => {
	expect(parseDatasetFile("not json").ok).toBe(false);
	expect(parseDatasetFile(JSON.stringify({ name: "No cases" })).ok).toBe(false);
});
