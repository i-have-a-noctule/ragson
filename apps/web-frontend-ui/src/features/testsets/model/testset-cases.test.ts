import { expect, test } from "vitest";

import {
	casesInCategory,
	categoriesOf,
	formatSourcePaths,
	parseSourcePaths,
} from "./testset-cases";
import type { TestsetCase } from "./testset-types";

const testsetCase = (caseId: string, category: string | null): TestsetCase => ({
	case_id: caseId,
	question: "Q",
	expected_answer: "A",
	category,
	expected_source_paths: [],
});

test("lists categories once, sorted, without empty ones", () => {
	const cases = [
		testsetCase("1", "pricing"),
		testsetCase("2", null),
		testsetCase("3", "hr"),
		testsetCase("4", "pricing"),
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
	expect(formatSourcePaths(["a.md", "b.md"])).toBe("a.md, b.md");
});
