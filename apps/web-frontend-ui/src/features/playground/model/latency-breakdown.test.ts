import { expect, test } from "vitest";
import {
	attributedMilliseconds,
	componentMilliseconds,
	hasLatencyBreakdown,
	latencySegments,
	unattributedMilliseconds,
} from "./latency-breakdown";
import type { RAGResult } from "./playground-types";

const resultWith = (
	latencyMs: number,
	breakdown?: Record<string, number>,
): RAGResult => ({
	strategy: "simple",
	query: "What is RRF?",
	knowledge_base_ids: ["docs"],
	index_id: "default",
	answer: "Fusion.",
	chunks: [],
	trace: [],
	token_usage: { prompt_tokens: 1, completion_tokens: 1, model_calls: 1 },
	latency_ms: latencyMs,
	latency_breakdown: breakdown,
	model: "gpt",
	providers_used: [],
	created_at: "2026-01-01T00:00:00Z",
});

test("latencySegments follows the component order and attributes the rest to other", () => {
	const segments = latencySegments(
		resultWith(300, { answer_generation: 60, query_embedding: 40 }),
	);
	expect(segments.map((segment) => segment.label)).toEqual([
		"Query embedding",
		"Answer generation",
		"Other",
	]);
	expect(segments.map((segment) => segment.milliseconds)).toEqual([
		40, 60, 200,
	]);
});

test("unattributed time never goes negative and a missing breakdown reads as zero", () => {
	expect(unattributedMilliseconds(resultWith(50, { vector_search: 80 }))).toBe(
		0,
	);
	expect(componentMilliseconds(resultWith(10), "vector_search")).toBe(0);
	expect(attributedMilliseconds(resultWith(10))).toBe(0);
	expect(hasLatencyBreakdown(resultWith(10))).toBe(false);
	expect(hasLatencyBreakdown(resultWith(10, {}))).toBe(false);
	expect(hasLatencyBreakdown(resultWith(10, { vector_search: 1 }))).toBe(true);
});
