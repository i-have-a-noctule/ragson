import { expect, test } from "vitest";

import type { RAGResult, StrategyRun } from "./playground-types";
import {
	buildScoreboardColumn,
	collectPassageUsage,
	compareByUsageThenRank,
	fastestLatency,
	METRICS,
	nextSort,
	percentOf,
	sharePercentOf,
	sortRuns,
} from "./run-metrics";

const resultWith = (
	indexId: string,
	latencyMs: number,
	chunkIds: string[] = ["chunk-1"],
): RAGResult => ({
	strategy: "simple",
	query: "What is RRF?",
	knowledge_base_ids: ["docs"],
	index_id: indexId,
	answer: "Fusion.",
	chunks: chunkIds.map((chunkId) => ({
		chunk_id: chunkId,
		concept: {
			is_stale: false,
			source_ids: [],
			status: "stable",
			tags: [],
			trust_tier: "unverified",
		},
		concept_path: `${chunkId}.md`,
		content_hash: "hash",
		heading_path: null,
		knowledge_base_id: "docs",
		ordinal: 0,
		score: 0.5,
		signals: { ranking_fallback: false },
		text: "text",
	})),
	trace: [],
	token_usage: { prompt_tokens: 10, completion_tokens: 2, model_calls: 1 },
	latency_ms: latencyMs,
	model: "gpt",
	providers_used: [],
	created_at: "2026-01-01T00:00:00Z",
});

const runWith = (indexId: string, latencyMs: number): StrategyRun => ({
	strategy: "simple",
	index_id: indexId,
	status: "done",
	result: resultWith(indexId, latencyMs),
});

const pendingRun: StrategyRun = {
	strategy: "simple",
	index_id: "default",
	status: "pending",
	result: null,
};

const latencyMetric = METRICS.find((metric) => metric.key === "latency");
if (!latencyMetric) throw new Error("latency metric is missing");

test("sortRuns keeps catalog order, sorts by metric, and leaves unfinished runs last", () => {
	const runs = [runWith("slow", 300), runWith("fast", 100), pendingRun];
	expect(sortRuns(runs, { key: "order", direction: "asc" })).toEqual(runs);
	expect(
		sortRuns(runs, { key: "order", direction: "desc" }).map(
			(run) => run.index_id,
		),
	).toEqual(["default", "fast", "slow"]);
	const sorted = sortRuns(runs, { key: "latency", direction: "asc" });
	expect(sorted.map((run) => run.index_id)).toEqual([
		"fast",
		"slow",
		"default",
	]);
});

test("nextSort switches key to ascending and toggles the direction", () => {
	expect(nextSort({ key: "order", direction: "asc" }, "latency")).toEqual({
		key: "latency",
		direction: "asc",
	});
	expect(nextSort({ key: "latency", direction: "asc" }, "latency")).toEqual({
		key: "latency",
		direction: "desc",
	});
});

test("buildScoreboardColumn highlights the lowest only with distinct comparable results", () => {
	const single = buildScoreboardColumn(latencyMetric, [resultWith("a", 100)]);
	expect(single.highlightsLowest).toBe(false);
	const distinct = buildScoreboardColumn(latencyMetric, [
		resultWith("a", 100),
		resultWith("b", 200),
	]);
	expect(distinct).toMatchObject({
		lowest: 100,
		maximum: 200,
		highlightsLowest: true,
	});
	const allEqual = buildScoreboardColumn(latencyMetric, [
		resultWith("a", 100),
		resultWith("b", 100),
	]);
	expect(allEqual.highlightsLowest).toBe(false);
});

test("collectPassageUsage merges ranks per strategy on one index and splits passages by index", () => {
	const usage = collectPassageUsage([
		resultWith("default", 100, ["shared", "only-here"]),
		{ ...resultWith("default", 100, ["shared"]), strategy: "hybrid_bm25" },
		resultWith("rebuild", 100, ["shared"]),
	]);
	const shared = usage.find(
		(entry) => entry.conceptPath === "shared.md" && entry.indexId === "default",
	);
	const onOtherIndex = usage.find(
		(entry) => entry.conceptPath === "shared.md" && entry.indexId === "rebuild",
	);
	const unique = usage.find((entry) => entry.conceptPath === "only-here.md");
	if (!shared || !onOtherIndex || !unique) {
		throw new Error("usage entries are missing");
	}
	expect(shared.ranksByRunKey.size).toBe(2);
	expect(unique.ranksByRunKey.size).toBe(1);
	expect(onOtherIndex.ranksByRunKey.size).toBe(1);
	expect([...shared.ranksByRunKey.values()]).toEqual([1, 1]);
	expect(compareByUsageThenRank(shared, unique)).toBeLessThan(0);
});

test("percent helpers guard a zero total", () => {
	expect(percentOf(10, 0)).toBe(0);
	expect(percentOf(10, 100)).toBe(10);
	expect(sharePercentOf(50, resultWith("a", 200))).toBe(25);
	expect(sharePercentOf(50, resultWith("a", 0))).toBe(0);
	expect(fastestLatency([100])).toBeNaN();
	expect(fastestLatency([100, 40])).toBe(40);
});
