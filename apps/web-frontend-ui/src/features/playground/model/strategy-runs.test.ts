import { expect, test } from "vitest";

import type { RAGResult, RunView, StrategyRun } from "./playground-types";
import {
	comparesIndexes,
	findRun,
	finishedResults,
	hasResult,
	parseRunKey,
	playgroundRuns,
	runKeyFor,
	runKeyOf,
	runTitle,
} from "./strategy-runs";

const result: RAGResult = {
	strategy: "simple",
	query: "What is RRF?",
	knowledge_base_ids: ["docs"],
	index_id: "default",
	answer: "Fusion.",
	chunks: [],
	trace: [],
	token_usage: { prompt_tokens: 1, completion_tokens: 1, model_calls: 1 },
	latency_ms: 10,
	model: "gpt",
	providers_used: [],
	created_at: "2026-01-01T00:00:00Z",
};

const finishedRun: StrategyRun = {
	strategy: "simple",
	index_id: "default",
	status: "done",
	result,
};

const pendingRun: StrategyRun = {
	strategy: "hybrid_bm25",
	index_id: "default",
	status: "pending",
	result: null,
};

const view: RunView = {
	query: "What is RRF?",
	strategies: ["simple", "hybrid_bm25"],
	indexIds: ["default"],
	indexDescriptions: {},
	settingsLine: "",
	snapshot: { runs: [finishedRun, pendingRun] } as RunView["snapshot"],
	fatalError: null,
};

test("run keys round-trip through parseRunKey and reject unknown shapes", () => {
	const focus = { strategy: "simple" as const, indexId: "default" };
	expect(runKeyFor(focus.strategy, focus.indexId)).toBe("simple::default");
	expect(parseRunKey("simple::default")).toEqual(focus);
	expect(parseRunKey("not-a-strategy::default")).toBeNull();
	expect(parseRunKey("noseparator")).toBeNull();
	expect(runKeyOf(finishedRun)).toBe("simple::default");
});

test("playgroundRuns falls back to one pending run per strategy and index", () => {
	expect(playgroundRuns(view)).toEqual([finishedRun, pendingRun]);
	const planned = playgroundRuns({ ...view, snapshot: null });
	expect(planned).toHaveLength(2);
	expect(planned.every((run) => run.status === "pending")).toBe(true);
});

test("finishedResults keeps only runs with a result", () => {
	expect(finishedResults(view)).toEqual([result]);
	expect(finishedResults({ ...view, snapshot: null })).toEqual([]);
	expect(hasResult(finishedRun)).toBe(true);
	expect(hasResult(pendingRun)).toBe(false);
});

test("findRun matches strategy and index", () => {
	expect(findRun(view, { strategy: "hybrid_bm25", indexId: "default" })).toBe(
		pendingRun,
	);
	expect(
		findRun(view, { strategy: "simple", indexId: "other-index" }),
	).toBeUndefined();
});

test("runTitle appends the index only when several indexes are compared", () => {
	expect(comparesIndexes(view)).toBe(false);
	expect(runTitle(view, "simple", "default")).not.toContain("default");
	const comparing: RunView = { ...view, indexIds: ["default", "rebuild"] };
	expect(comparesIndexes(comparing)).toBe(true);
	expect(runTitle(comparing, "simple", "default")).toContain("default");
});
