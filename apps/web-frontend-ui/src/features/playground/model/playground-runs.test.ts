import { expect, test } from "vitest";

import { readBatchRequest } from "./batch-requests";
import { liveRunOf, storedRunOf } from "./playground-runs";
import type {
	BatchJobSnapshot,
	ExecutionRecord,
	PlaygroundSelection,
	RAGResult,
} from "./playground-types";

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

const snapshot: BatchJobSnapshot = {
	job_id: "job-1",
	status: "running",
	strategies: ["simple", "hybrid_bm25"],
	index_ids: ["default"],
	runs: [
		{ strategy: "simple", index_id: "default", status: "done", result },
		{ strategy: "hybrid_bm25", index_id: "default", status: "running" },
	],
	created_at: "2026-01-01T00:00:00Z",
};

const selection: PlaygroundSelection = {
	query: " What is RRF? ",
	strategies: new Set(["hybrid_bm25", "simple"]),
	knowledgeBaseIds: ["docs"],
	indexIds: ["default"],
	providers: {},
	unavailableStrategies: new Map(),
};

test("builds a batch in catalog order with only the changed parameters", () => {
	const draft = readBatchRequest(selection, () => ({ simple: { top_k: 8 } }));
	expect(draft).toEqual({
		ok: true,
		batch: {
			query: "What is RRF?",
			strategies: ["simple", "hybrid_bm25"],
			knowledge_base_ids: ["docs"],
			index_ids: ["default"],
			providers: {},
			parameters: { simple: { top_k: 8 } },
		},
	});
	expect(readBatchRequest({ ...selection, indexIds: [] }, () => ({}))).toEqual({
		ok: false,
		message: "Pick at least one index to run against.",
	});
});

test("describes a submitted run and keeps running until polling sees it end", () => {
	const draft = readBatchRequest(selection, () => ({}));
	if (!draft.ok) throw new Error(draft.message);
	const run = liveRunOf({
		jobId: "job-1",
		submission: {
			batch: draft.batch,
			indexDescriptions: {},
			submittedAt: 1000,
		},
		snapshot,
		pollFailure: null,
		endedAtMs: null,
	});
	expect(run.view.settingsLine).toBe(
		"docs · 1 index · 2 runs · research default parameters",
	);
	expect(run.startedAtMs).toBe(1000);
	expect(run.finishedAtMs).toBeNull();
});

test("recovers the question from an answer after a reload, and reports a lost job", () => {
	const run = liveRunOf({
		jobId: "job-1",
		submission: undefined,
		snapshot,
		pollFailure: { kind: "job_lost" },
		endedAtMs: 5000,
	});
	expect(run.view.query).toBe("What is RRF?");
	expect(run.view.fatalError).toMatch(/no longer has this job/);
	expect(run.finishedAtMs).toBe(5000);
});

test("reads a saved single run as a one-run comparison", () => {
	const record: ExecutionRecord = {
		summary: {
			execution_id: "exec-1",
			kind: "single",
			status: "completed",
			question: "What is RRF?",
			knowledge_base_ids: ["docs"],
			strategies: ["simple"],
			index_ids: ["default"],
			run_count: 1,
			scored_count: 0,
			passed_count: 0,
			created_at: "2026-01-01T00:00:00Z",
		},
		single: { result, evaluation: null },
	};
	const run = storedRunOf(record, {});
	expect(run?.view.snapshot?.runs).toHaveLength(1);
	expect(run?.view.settingsLine).toBe("docs · 1 index · 1 runs · saved run");
	expect(storedRunOf({ summary: record.summary }, {})).toBeNull();
});
