import { describe, expect, it } from "vitest";
import {
	contentWords,
	percentileOf,
	tokenRecall,
} from "./answer-check-formulas";
import { sampleScores } from "./answer-check-sample";

describe("answer check sample", () => {
	it("scores the words of an answer with the server formulas", () => {
		const { recall } = sampleScores("agentic");
		expect(recall.wanted).toHaveLength(13);
		expect(recall.value).toBeCloseTo(recall.found.length / 13);
		expect(contentWords("the unused days of vacation").sort()).toEqual([
			"days",
			"unused",
			"vacation",
		]);
		expect(tokenRecall("anything", "of the").value).toBeNull();
	});

	it("finds the made-up sentence, its figures and its source", () => {
		const scores = sampleScores("hybrid");
		expect(
			scores.support.sentences.map(({ words, supported }) => [
				supported,
				words.length,
			]),
		).toEqual([
			[6, 7],
			[2, 6],
		]);
		expect(scores.figures).toEqual(["2026", "December"]);
		expect(scores.outside).toEqual(["finance/payroll-calendar.md"]);
		expect(scores.hallucinated).toBeGreaterThan(0.4);
	});

	it("flags nothing in a grounded answer", () => {
		const scores = sampleScores("rerank");
		expect(scores.figures).toEqual([]);
		expect(scores.outside).toEqual([]);
		expect(scores.hallucinated).toBe(0);
	});

	it("compares the figures of one answer with every other", () => {
		const { ownFigures, pairs, agreement } = sampleScores("rerank");
		expect(ownFigures).toEqual(["26", "5", "31"]);
		expect(pairs.map(({ value }) => value)).toEqual([0, 0.25, 1]);
		expect(agreement).toBeCloseTo(1.25 / 3);
	});

	it("interpolates a percentile between the two nearest ranks", () => {
		expect(
			percentileOf([2.1, 2.2, 2.3, 2.4, 2.4, 2.5, 2.6, 2.8, 3.1, 5.6], 0.9),
		).toBeCloseTo(3.35);
	});
});
