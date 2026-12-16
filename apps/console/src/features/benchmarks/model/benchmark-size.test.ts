import { expect, test } from "vitest";
import { describeBenchmarkSize } from "./benchmark-size";
import { installCaption, isAnyInstalling } from "./install-steps";

test("the size of a benchmark reads as counts, megabytes and an estimate of tokens", () => {
	expect(
		describeBenchmarkSize({
			document_count: 2474,
			case_count: 824,
			download_bytes: 41_000_000,
			approximate_tokens: 21_000_000,
		}),
	).toEqual({
		documents: "2,474",
		questions: "824",
		download: "41 MB",
		tokensToEmbed: "~21M",
	});
	expect(
		describeBenchmarkSize({
			document_count: 609,
			case_count: 2556,
			download_bytes: 4_170_000,
			approximate_tokens: 1_630_000,
		}).tokensToEmbed,
	).toBe("~1.6M");
});

test("an install names its step and counts the steps", () => {
	expect(installCaption({ step: "unpacking", done: 1, total: 4 })).toBe(
		"Unpacking the bundle · 1 / 4",
	);
	expect(installCaption(null)).toBe("Starting");
});

test("the list polls only while a benchmark installs", () => {
	expect(isAnyInstalling(undefined)).toBe(false);
	expect(isAnyInstalling([])).toBe(false);
});
