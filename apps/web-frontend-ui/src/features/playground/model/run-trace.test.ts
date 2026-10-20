import { expect, test } from "vitest";
import type { RAGResult, RetrievedChunk, RunView } from "./playground-types";
import {
	buildCandidateRows,
	buildFlow,
	buildSignalStages,
	citedPaths,
	defaultFocus,
	splitStepName,
	toolCallsOf,
	truncationNote,
} from "./run-trace";
import {
	BM25_RETRIEVAL_STEP,
	RANK_FUSION_STEP,
	VECTOR_RETRIEVAL_STEP,
} from "./trace-steps";

const chunk = (chunkId: string, score: number): RetrievedChunk => ({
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
	score,
	signals: { ranking_fallback: false },
	text: `text of ${chunkId}`,
});

const vectorChunks = [chunk("kept", 0.9), chunk("pool-only", 0.8)];
const bm25Chunks = [chunk("kept", 0.4)];
const fusedChunks = [chunk("kept", 0.02)];

const hybridResult: RAGResult = {
	strategy: "hybrid_bm25",
	query: "What is RRF?",
	knowledge_base_ids: ["docs"],
	index_id: "default",
	answer: "Fusion merges rankings [kept.md].",
	chunks: [chunk("kept", 0.9)],
	trace: [
		{
			step: VECTOR_RETRIEVAL_STEP,
			latency_ms: 100,
			detail: { retrieved: 2, chunks: vectorChunks },
		},
		{
			step: BM25_RETRIEVAL_STEP,
			latency_ms: 100,
			detail: { retrieved: 1, chunks: bm25Chunks },
		},
		{
			step: RANK_FUSION_STEP,
			latency_ms: 100,
			detail: { fused: 1, chunks: fusedChunks },
		},
	],
	token_usage: { prompt_tokens: 1, completion_tokens: 1, model_calls: 1 },
	latency_ms: 300,
	model: "gpt",
	providers_used: [],
	created_at: "2026-01-01T00:00:00Z",
};

test("splitStepName separates the step from its suffix", () => {
	expect(splitStepName("agent.tool:search")).toEqual(["agent.tool", "search"]);
	expect(splitStepName("retrieve.vector")).toEqual([
		"retrieve.vector",
		undefined,
	]);
});

test("buildFlow draws back-to-back retrievals side by side and shares the total latency", () => {
	const stages = buildFlow(hybridResult);
	expect(stages).toHaveLength(2);
	expect(stages[0].nodes.map((node) => node.label)).toEqual([
		"Vector search",
		"BM25 keyword search",
	]);
	expect(stages[0].latencyMs).toBe(200);
	expect(stages[0].sharePercent).toBeCloseTo(200 / 3, 5);
	expect(stages[1].nodes).toHaveLength(1);
	expect(stages[1].nodes[0].label).toBe("Rank fusion (RRF)");
});

test("buildSignalStages groups retrieval signals and falls back to the returned passages", () => {
	const stages = buildSignalStages(hybridResult);
	expect(stages.map((stage) => stage.label)).toEqual(["Retrieval", "Fusion"]);
	expect(stages[0].signals.map((signal) => signal.label)).toEqual([
		"Vector",
		"BM25",
	]);
	expect(stages[0].signals[0].entries.get("kept")?.rank).toBe(1);

	const simpleResult: RAGResult = {
		...hybridResult,
		strategy: "simple",
		chunks: vectorChunks,
		trace: [],
	};
	const fallback = buildSignalStages(simpleResult);
	expect(fallback).toHaveLength(1);
	expect(fallback[0].signals[0].label).toBe("Vector");
	expect(fallback[0].signals[0].entries.size).toBe(2);
});

test("buildCandidateRows ranks context passages first and names the stage that cut the rest", () => {
	const stages = buildSignalStages(hybridResult);
	const rows = buildCandidateRows(hybridResult, stages);
	expect(rows.map((row) => row.chunk.chunk_id)).toEqual(["kept", "pool-only"]);
	expect(rows[0]).toMatchObject({ contextRank: 1, cutAt: "Fusion" });
	expect(rows[1].contextRank).toBeNull();
});

test("truncationNote reports only a trace list shorter than its candidate pool", () => {
	expect(truncationNote(hybridResult)).toBe("");
	const truncated: RAGResult = {
		...hybridResult,
		trace: [
			{
				step: "rerank.llm",
				latency_ms: 100,
				detail: { candidates: 10, chunks: fusedChunks },
			},
		],
	};
	expect(truncationNote(truncated)).toContain("top 1 of 10");
});

test("citedPaths lists each cited concept once", () => {
	expect(citedPaths("See [a.md] and again [a.md] then [b.md]")).toEqual([
		"a.md",
		"b.md",
	]);
});

test("toolCallsOf collects agent tool steps with stable keys", () => {
	const agenticResult: RAGResult = {
		...hybridResult,
		trace: [
			{ step: "agent.tool:search", latency_ms: 10, detail: {} },
			{ step: "agent.done", latency_ms: 5, detail: {} },
		],
	};
	expect(toolCallsOf(agenticResult)).toEqual([
		{ key: "trace-step-0", step: agenticResult.trace[0] },
	]);
});

test("defaultFocus picks the first run with a result, falling back to the first planned", () => {
	const view: RunView = {
		query: "What is RRF?",
		strategies: ["hybrid_bm25", "simple"],
		indexIds: ["default"],
		indexDescriptions: {},
		settingsLine: "",
		fatalError: null,
		snapshot: {
			job_id: "job-1",
			status: "running",
			strategies: ["hybrid_bm25", "simple"],
			index_ids: ["default"],
			runs: [
				{ strategy: "hybrid_bm25", index_id: "default", status: "running" },
				{
					strategy: "simple",
					index_id: "default",
					status: "done",
					result: hybridResult,
				},
			],
			created_at: "2026-01-01T00:00:00Z",
		},
	};
	expect(defaultFocus(view)).toEqual({
		strategy: "simple",
		indexId: "default",
	});
	expect(defaultFocus({ ...view, snapshot: null })).toEqual({
		strategy: "hybrid_bm25",
		indexId: "default",
	});
});
