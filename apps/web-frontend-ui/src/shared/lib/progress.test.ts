import { expect, test } from "vitest";

import { progressCaption, progressPercent, STARTING_CAPTION } from "./progress";

const LABELS = { embedding: "Embedding chunks" };

test("captions a counted step with thousands separators", () => {
	expect(
		progressCaption({ step: "embedding", done: 340, total: 1200 }, LABELS),
	).toBe("Embedding chunks · 340 / 1,200");
});

test("captions a single-unit step with its label only", () => {
	expect(
		progressCaption({ step: "embedding", done: 0, total: 1 }, LABELS),
	).toBe("Embedding chunks");
});

test("falls back to the raw step name and to a starting caption", () => {
	expect(progressCaption({ step: "mystery", done: 1, total: 4 }, LABELS)).toBe(
		"mystery · 1 / 4",
	);
	expect(progressCaption(null, LABELS)).toBe(STARTING_CAPTION);
});

test("percent is indeterminate without progress and complete for an empty step", () => {
	expect(progressPercent(undefined)).toBeNull();
	expect(progressPercent({ step: "embedding", done: 0, total: 0 })).toBe(100);
	expect(progressPercent({ step: "embedding", done: 3, total: 4 })).toBe(75);
});
