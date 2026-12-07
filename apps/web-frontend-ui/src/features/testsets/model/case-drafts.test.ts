import { expect, test } from "vitest";

import {
	type CaseDraftRow,
	emptyCaseDraftRow,
	isBlankCaseDraftRow,
	readCaseDraftRows,
} from "./case-drafts";

const row = (key: string, overrides: Partial<CaseDraftRow>): CaseDraftRow => ({
	...emptyCaseDraftRow(key),
	...overrides,
});

test("sends filled rows as case drafts and skips blank rows", () => {
	const { cases, problems } = readCaseDraftRows([
		row("a", {
			question: " How many vacation days? ",
			expectedAnswer: "20 days.",
			category: "single_hop_fact",
			sourcePaths: "policies/leave.md, policies/holidays.md",
		}),
		emptyCaseDraftRow("b"),
	]);
	expect(problems).toEqual([]);
	expect(cases).toEqual([
		{
			question: "How many vacation days?",
			expected_answer: "20 days.",
			category: "single_hop_fact",
			expected_source_paths: ["policies/leave.md", "policies/holidays.md"],
		},
	]);
});

test("names the missing fields of a half-filled row by its number", () => {
	const { cases, problems } = readCaseDraftRows([
		emptyCaseDraftRow("a"),
		row("b", { sourcePaths: "policies/leave.md" }),
		row("c", { question: "Who approves remote work?" }),
	]);
	expect(cases).toEqual([]);
	expect(problems).toEqual([
		{ key: "b", field: "question", message: "Case 2 needs its question." },
		{
			key: "b",
			field: "expectedAnswer",
			message: "Case 2 needs its expected answer.",
		},
		{
			key: "c",
			field: "expectedAnswer",
			message: "Case 3 needs its expected answer.",
		},
	]);
});

test("treats a row with only a category as filled in", () => {
	expect(isBlankCaseDraftRow(emptyCaseDraftRow("a"))).toBe(true);
	expect(isBlankCaseDraftRow(row("a", { category: "multi_hop" }))).toBe(false);
});
