import { describe, expect, it } from "vitest";
import {
	METRICS_OUTSIDE_THE_SCOREBOARD_ORDER,
	metricLabelOf,
} from "./metric-displays";
import {
	decideSampleCase,
	longestCommonSequence,
	rougeL,
	SAMPLE_CLEAR_CASE,
	SAMPLE_CLOSE_CASE,
	SAMPLE_DUEL_RECORD,
	SAMPLE_EVEN_BAND,
	SAMPLE_EXPECTED_RANKS,
	SAMPLE_RETRIEVAL,
	SAMPLE_ROUGE,
	winRateOf,
	wordTokensOf,
} from "./metric-explainer-sample";
import {
	EXPLAINED_TOPIC_ORDER,
	explainedTopicOf,
	labelOfTopic,
	METRIC_EXPLAINERS,
} from "./metric-explainers";
import { MEAN_COLUMNS } from "./scoreboard-columns";
import { pairingResultOf } from "./win-rate-matrix";

describe("metric explainer sample", () => {
	it("scores the ranked sources with the server formulas", () => {
		expect(SAMPLE_EXPECTED_RANKS).toEqual([2, 4]);
		expect(SAMPLE_RETRIEVAL.hitRate).toBe(1);
		expect(SAMPLE_RETRIEVAL.precision).toBeCloseTo(0.4);
		expect(SAMPLE_RETRIEVAL.recall).toBeCloseTo(2 / 3);
		expect(SAMPLE_RETRIEVAL.reciprocalRank).toBe(0.5);
		const gain = 1 / Math.log2(3) + 1 / Math.log2(5);
		const idealGain = 1 + 1 / Math.log2(3) + 1 / Math.log2(4);
		expect(SAMPLE_RETRIEVAL.normalizedGain).toBeCloseTo(gain / idealGain);
		expect(SAMPLE_RETRIEVAL.normalizedGain).toBeCloseTo(0.498, 3);
	});

	it("scores ROUGE-L on the longest common word sequence", () => {
		expect(SAMPLE_ROUGE.commonLength).toBe(6);
		expect(SAMPLE_ROUGE.precision).toBeCloseTo(0.6);
		expect(SAMPLE_ROUGE.recall).toBeCloseTo(6 / 11);
		expect(SAMPLE_ROUGE.f1).toBeCloseTo((2 * 0.6 * (6 / 11)) / (0.6 + 6 / 11));
		expect(rougeL("unrelated words", "the expected answer")?.f1).toBe(0);
		expect(rougeL("anything", "")).toBeNull();
	});

	it("finds the positions of a common sequence in both texts", () => {
		const sequence = longestCommonSequence(
			wordTokensOf("a b c d"),
			wordTokensOf("b x d"),
		);
		expect(sequence).toEqual({
			answerPositions: [1, 3],
			expectedPositions: [0, 2],
		});
	});

	it("decides a case on quality, then on latency", () => {
		expect(
			decideSampleCase(SAMPLE_CLEAR_CASE.first, SAMPLE_CLEAR_CASE.second),
		).toEqual({ winner: "first", reason: "answer" });
		expect(
			decideSampleCase(SAMPLE_CLOSE_CASE.first, SAMPLE_CLOSE_CASE.second),
		).toEqual({ winner: "second", reason: "latency" });
		expect(winRateOf(SAMPLE_DUEL_RECORD)).toBeCloseTo(0.6);
		expect(
			pairingResultOf(winRateOf(SAMPLE_DUEL_RECORD), SAMPLE_EVEN_BAND),
		).toBe("win");
	});
});

describe("metric explainers", () => {
	it("explains every metric of the scoreboard and every other signal", () => {
		const shownMetrics = [
			...MEAN_COLUMNS.map((scoreColumn) => scoreColumn.metric),
			...METRICS_OUTSIDE_THE_SCOREBOARD_ORDER,
		];
		expect(new Set(EXPLAINED_TOPIC_ORDER)).toEqual(
			new Set([...shownMetrics, "winner"]),
		);
		expect(EXPLAINED_TOPIC_ORDER).toHaveLength(
			new Set(EXPLAINED_TOPIC_ORDER).size,
		);
		expect(Object.keys(METRIC_EXPLAINERS)).toHaveLength(
			EXPLAINED_TOPIC_ORDER.length,
		);
	});

	it("names each metric as the scoreboard does", () => {
		expect(labelOfTopic("precision_at_k")).toBe(
			metricLabelOf("precision_at_k"),
		);
		expect(labelOfTopic("precision_at_k")).toBe("Precision@k");
		expect(labelOfTopic("winner")).toBe("How we pick a winner");
	});

	it("falls back to Correct for an unknown topic", () => {
		expect(explainedTopicOf("source_recall")).toBe("source_recall");
		expect(explainedTopicOf("bogus")).toBe("correctness_probability");
		expect(explainedTopicOf("toString")).toBe("correctness_probability");
		expect(explainedTopicOf(undefined)).toBe("correctness_probability");
	});

	it("leaves no section empty", () => {
		for (const explainer of Object.values(METRIC_EXPLAINERS)) {
			expect(explainer.summary).not.toBe("");
			expect(explainer.howItWorks.length).toBeGreaterThan(0);
			expect(explainer.goodFor.length).toBeGreaterThan(0);
			expect(explainer.watchOutFor.length).toBeGreaterThan(0);
		}
	});
});
