import { expect, test } from "vitest";

import { answerLines, clipText, wrapWords } from "./explainer-text";

test("wraps words without splitting them", () => {
	expect(wrapWords("one two three four", 9)).toEqual([
		"one two",
		"three",
		"four",
	]);
	expect(wrapWords("short", 20)).toEqual(["short"]);
});

test("clips long text with an ellipsis", () => {
	expect(clipText("abcdef", 4)).toBe("abc…");
	expect(clipText("abc", 4)).toBe("abc");
});

test("keeps citations whole and separates them from prose", () => {
	const lines = answerLines(
		"Up to 5 days [policies/pto.md]. By 31 March [company/cal.md].",
		31,
	);
	expect(lines.map((line) => line.segments)).toEqual([
		[
			{ text: "Up to 5 days", isCitation: false },
			{ text: " [policies/pto.md].", isCitation: true },
		],
		[
			{ text: "By 31 March", isCitation: false },
			{ text: " [company/cal.md].", isCitation: true },
		],
	]);
	expect(lines.map((line) => line.citedPaths)).toEqual([
		["policies/pto.md"],
		["company/cal.md"],
	]);
});
