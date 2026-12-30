/**
 * The values of a sweep, read from the text that the user types.
 *
 * Catches:
 * - a value outside the bounds of its setting, which the server refuses after Start
 * - the same value twice, which pays for one contender two times
 * - a typing mistake that disappears with no message
 */
import * as fc from "fast-check";
import { expect, test } from "vitest";
import type { ParameterSpec } from "@/features/strategies";
import { readSweepValues } from "./contender-draft";

const passages: ParameterSpec = {
	name: "top_k",
	title: "Passages",
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 50,
	options: [],
	recommended_range: "",
	sources: [],
};
const minimumScore: ParameterSpec = {
	...passages,
	name: "minimum_score",
	title: "Minimum score",
	type: "number",
	minimum: null,
	exclusive_minimum: 0,
	maximum: 1,
};
const typedText = fc
	.array(
		fc.oneof(
			fc.integer({ min: -5, max: 60 }).map(String),
			fc.double({ min: -1, max: 2 }).map(String),
			fc.constantFrom("", " ", "1e400", "0x10", "five", "-0"),
		),
	)
	.map((parts) => parts.join(", "));
const acceptedValues = (text: string, spec: ParameterSpec) => {
	const read = readSweepValues(text, spec);
	return read.ok ? read.values : [];
};

test("each accepted value is one that the server accepts, and shows once", async () => {
	await fc.assert(
		fc.property(typedText, (text) => {
			const counts = acceptedValues(text, passages);
			const scores = acceptedValues(text, minimumScore);

			expect(
				counts.every(
					(count) => Number.isInteger(count) && count >= 1 && count <= 50,
				),
			).toBe(true);
			expect(scores.every((score) => score > 0 && score <= 1)).toBe(true);
			expect(new Set(counts).size).toBe(counts.length);
		}),
		{ numRuns: 500 },
	);
});

test("the bounds are accepted and the order stays", () => {
	expect(readSweepValues("50, 1, 5, 5", passages)).toEqual({
		ok: true,
		values: [50, 1, 5],
	});
});

test("a setting with no bounds still refuses text and infinity", () => {
	const unbounded = { ...minimumScore, exclusive_minimum: null, maximum: null };

	expect(readSweepValues("five", unbounded).ok).toBe(false);
	expect(readSweepValues("1e400", unbounded).ok).toBe(false);
	expect(readSweepValues("-3.5", unbounded).ok).toBe(true);
});

test.each([
	["5, 51", "51 is not a valid passages."],
	["5, 2.5", "2.5 is not a valid passages."],
	["five", "five is not a valid passages."],
	[" , ", "Type at least one value."],
])("%s gets a message", (text, message) => {
	expect(readSweepValues(text, passages)).toEqual({ ok: false, message });
});
