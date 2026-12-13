import { expect, test } from "vitest";

import type { RAGResult } from "./experiment-types";
import {
	formatStageTime,
	meanStageLatency,
	scorecardStageLatency,
	totalMilliseconds,
} from "./stage-latency";

const meanOf = (milliseconds: number) => ({
	mean: milliseconds,
	confidence_interval_low: milliseconds,
	confidence_interval_high: milliseconds,
	sample_count: 3,
});

const result = (
	latencyMs: number,
	breakdown: Record<string, number>,
): RAGResult => ({
	answer: "",
	audit: [],
	fallbacks: [],
	chunks: [],
	created_at: "2026-12-01T10:00:00Z",
	index_id: "default",
	knowledge_base_ids: ["docs"],
	latency_breakdown: breakdown,
	latency_ms: latencyMs,
	model: "gpt",
	providers_used: [],
	query: "q",
	refused: false,
	strategy: "hybrid_bm25",
	token_usage: {
		completion_tokens: 0,
		prompt_tokens: 0,
		cached_prompt_tokens: 0,
		model_calls: 0,
	},
	tool_reads: [],
	trace: [],
});

test("averages each stage over the answers and keeps the unattributed time", () => {
	const stages = meanStageLatency([
		result(1000, {
			query_embedding: 100,
			vector_search: 200,
			passage_diversity: 50,
			candidate_ranking: 50,
			answer_generation: 500,
		}),
		result(600, {
			query_embedding: 100,
			vector_search: 100,
			answer_generation: 300,
		}),
	]);
	expect(stages).toEqual([
		{ group: "embedding", label: "Embedding", milliseconds: 100 },
		{ group: "search", label: "Database fetch and search", milliseconds: 150 },
		{ group: "scoring", label: "Scoring and ranking", milliseconds: 50 },
		{ group: "answer", label: "Answer generation", milliseconds: 400 },
		{ group: "other", label: "Other", milliseconds: 100 },
	]);
	expect(totalMilliseconds(stages)).toBe(800);
});

test("the vector fetch and the tool reads are search, the diversity is ranking", () => {
	expect(
		meanStageLatency([
			result(100, { vector_fetch: 20, tool_read: 30, passage_diversity: 50 }),
		]),
	).toEqual([
		{ group: "search", label: "Database fetch and search", milliseconds: 50 },
		{ group: "scoring", label: "Scoring and ranking", milliseconds: 50 },
	]);
});

test("a component the map does not know counts as other", () => {
	expect(meanStageLatency([result(100, { new_stage: 40 })])).toEqual([
		{ group: "other", label: "Other", milliseconds: 100 },
	]);
	expect(meanStageLatency([])).toEqual([]);
});

test("the scorecard stages add the component means and put unattributed time in Other", () => {
	const stages = scorecardStageLatency({
		contender_id: "hybrid",
		strategy: "hybrid_bm25",
		index_id: "default",
		fallback_runs: 0,
		metrics: {},
		stage_latency: {
			vector_search: meanOf(100),
			document_fetch: meanOf(50),
			lexical_search: meanOf(30),
			answer_generation: meanOf(900),
			unattributed: meanOf(40),
		},
	});
	expect(stages.map((stage) => [stage.group, stage.milliseconds])).toEqual([
		["search", 180],
		["answer", 900],
		["other", 40],
	]);
});

test("prints milliseconds under a second and seconds above", () => {
	expect(formatStageTime(995.4)).toBe("995 ms");
	expect(formatStageTime(2200)).toBe("2.20 s");
});

test("query enrichment is its own first stage", () => {
	expect(
		meanStageLatency([
			result(500, { query_enrichment: 300, answer_generation: 200 }),
		]),
	).toEqual([
		{ group: "query_enrichment", label: "Query enrichment", milliseconds: 300 },
		{ group: "answer", label: "Answer generation", milliseconds: 200 },
	]);
});
