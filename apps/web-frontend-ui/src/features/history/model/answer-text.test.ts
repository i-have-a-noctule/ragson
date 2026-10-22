import { expect, test } from "vitest";

import { answerSegments } from "./answer-text";

test("splits bold runs and citations with offset keys", () => {
	const segments = answerSegments(
		"See **26 days [hr/pto.md]** and [hr/leave.md].",
	);
	expect(segments).toEqual([
		{
			key: "segment-0",
			isBold: false,
			pieces: [{ key: "piece-0", text: "See ", isCitation: false }],
		},
		{
			key: "segment-4",
			isBold: true,
			pieces: [
				{ key: "piece-6", text: "26 days ", isCitation: false },
				{ key: "piece-14", text: "hr/pto.md", isCitation: true },
			],
		},
		{
			key: "segment-27",
			isBold: false,
			pieces: [
				{ key: "piece-27", text: " and ", isCitation: false },
				{ key: "piece-32", text: "hr/leave.md", isCitation: true },
				{ key: "piece-45", text: ".", isCitation: false },
			],
		},
	]);
});

test("keeps keys unique for touching bold runs", () => {
	const keys = answerSegments("**a****b**").map((segment) => segment.key);
	expect(new Set(keys).size).toBe(keys.length);
});
