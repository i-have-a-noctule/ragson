import { expect, test } from "vitest";
import { CASES_PER_PAGE, casePage, describeCasePage } from "./case-pages";

const cases = Array.from({ length: 2556 }, (_, position) => `case-${position}`);

test("a page holds 200 cases and names its range", () => {
	const page = casePage(cases, 1);

	expect(page.cases).toHaveLength(CASES_PER_PAGE);
	expect(page.cases[0]).toBe("case-200");
	expect(page.pageCount).toBe(13);
	expect(describeCasePage(page, cases.length)).toBe("201 to 400 of 2,556");
});

test("the last page holds the rest, and a page past the end shows it", () => {
	const page = casePage(cases, 40);

	expect(page.pageIndex).toBe(12);
	expect(page.cases).toHaveLength(156);
	expect(describeCasePage(page, cases.length)).toBe("2,401 to 2,556 of 2,556");
});

test("no cases is one empty page", () => {
	const page = casePage([], 0);

	expect(page).toEqual({
		cases: [],
		pageIndex: 0,
		pageCount: 1,
		firstPosition: 1,
	});
});
