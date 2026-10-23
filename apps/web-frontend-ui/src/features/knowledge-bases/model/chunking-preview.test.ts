import { expect, test } from "vitest";

import {
	bucketLabel,
	highlightedOverlapLengths,
	MAX_PREVIEW_DOCUMENTS,
	previewAvailability,
} from "./chunking-preview";
import { pageSlots, visiblePageNumbers } from "./preview-pages";
import { overlapWithPrevious } from "./text-overlap";

test("finds the longest end of the previous chunk that starts the next one", () => {
	expect(overlapWithPrevious("the quick brown fox", "brown fox jumps")).toBe(9);
	expect(overlapWithPrevious("abc", "xyz")).toBe(0);
});

test("ignores overlaps too short to be deliberate", () => {
	const chunk = (text: string, ordinal: number) => ({
		text,
		ordinal,
		characters: text.length,
		heading_path: null,
	});
	expect(
		highlightedOverlapLengths([
			chunk("alpha beta gamma delta", 0),
			chunk("gamma delta epsilon", 1),
			chunk("on zeta", 2),
		]),
	).toEqual([0, 11, 0]);
});

test("labels size buckets", () => {
	expect(
		bucketLabel({
			lower_bound_characters: 0,
			upper_bound_characters: 500,
			chunks: 1,
		}),
	).toBe("under 500");
	expect(
		bucketLabel({
			lower_bound_characters: 500,
			upper_bound_characters: 1000,
			chunks: 1,
		}),
	).toBe("500 to 999");
	expect(
		bucketLabel({
			lower_bound_characters: 2000,
			upper_bound_characters: null,
			chunks: 1,
		}),
	).toBe("2,000+");
});

test("keeps the same number of page slots while paging", () => {
	expect(visiblePageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
	expect(visiblePageNumbers(1, 20)).toEqual([1, 2, 3, 4, 5, 6, 7, null, 20]);
	expect(visiblePageNumbers(10, 20)).toEqual([
		1,
		null,
		8,
		9,
		10,
		11,
		12,
		null,
		20,
	]);
	expect(visiblePageNumbers(20, 20)).toEqual([
		1,
		null,
		14,
		15,
		16,
		17,
		18,
		19,
		20,
	]);
});

test("keys page slots, naming each gap after the page that follows it", () => {
	expect(pageSlots(10, 20).map((slot) => slot.key)).toEqual([
		"page-1",
		"gap-before-8",
		"page-8",
		"page-9",
		"page-10",
		"page-11",
		"page-12",
		"gap-before-20",
		"page-20",
	]);
});

test("turns the chunk preview off for very large knowledge bases", () => {
	expect(previewAvailability(undefined)).toBe("loading");
	expect(previewAvailability(MAX_PREVIEW_DOCUMENTS - 1)).toBe("available");
	expect(previewAvailability(MAX_PREVIEW_DOCUMENTS)).toBe("too_large");
});
