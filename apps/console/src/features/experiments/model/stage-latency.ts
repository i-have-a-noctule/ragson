import {
	formatMs,
	formatSeconds,
	MILLISECONDS_PER_SECOND,
} from "@/shared/lib/format";
import type { RAGResult, StrategyScorecard } from "./experiment-types";

export type LatencyGroup =
	| "query_enrichment"
	| "embedding"
	| "search"
	| "scoring"
	| "llm_steps"
	| "answer"
	| "other";

// Stack order; the chart colors are validated for colorblind separation in this order.
export const LATENCY_GROUPS: readonly { id: LatencyGroup; label: string }[] = [
	{ id: "query_enrichment", label: "Query enrichment" },
	{ id: "embedding", label: "Embedding" },
	{ id: "search", label: "Database fetch and search" },
	{ id: "scoring", label: "Scoring and ranking" },
	{ id: "llm_steps", label: "LLM steps before the answer" },
	{ id: "answer", label: "Answer generation" },
	{ id: "other", label: "Other" },
];

// The backend's latency components (LatencyComponent in ragson_sdk/core/schemas.py) and the
// stage each one belongs to.
const COMPONENT_GROUPS: Readonly<Record<string, LatencyGroup>> = {
	query_enrichment: "query_enrichment",
	query_embedding: "embedding",
	vector_search: "search",
	vector_fetch: "search",
	document_fetch: "search",
	lexical_search: "search",
	graph_traversal: "search",
	fact_search: "search",
	tool_read: "search",
	candidate_ranking: "scoring",
	graph_ranking: "scoring",
	passage_diversity: "scoring",
	reranking: "scoring",
	fact_filter: "llm_steps",
	agent_reasoning: "llm_steps",
	answer_generation: "answer",
};

export interface StageLatency {
	group: LatencyGroup;
	label: string;
	milliseconds: number;
}

function groupMilliseconds(result: RAGResult): Map<LatencyGroup, number> {
	const byGroup = new Map<LatencyGroup, number>();
	let attributed = 0;
	for (const [component, milliseconds] of Object.entries(
		result.latency_breakdown ?? {},
	)) {
		const group = COMPONENT_GROUPS[component] ?? "other";
		byGroup.set(group, (byGroup.get(group) ?? 0) + milliseconds);
		attributed += milliseconds;
	}
	// Time the backend did not attribute to a stage: orchestration, serialization and tracing.
	const unattributed = Math.max(0, result.latency_ms - attributed);
	byGroup.set("other", (byGroup.get("other") ?? 0) + unattributed);
	return byGroup;
}

/** The mean time per stage over the answers of one contender, in stack order, without empty stages. */
export function meanStageLatency(
	results: readonly RAGResult[],
): StageLatency[] {
	if (results.length === 0) return [];
	const totals = new Map<LatencyGroup, number>();
	for (const result of results) {
		for (const [group, milliseconds] of groupMilliseconds(result))
			totals.set(group, (totals.get(group) ?? 0) + milliseconds);
	}
	return LATENCY_GROUPS.map(({ id, label }) => ({
		group: id,
		label,
		milliseconds: (totals.get(id) ?? 0) / results.length,
	})).filter((stage) => stage.milliseconds > 0);
}

/**
 * The mean time per stage from the scorecard summaries. The mean of a sum is the sum of the
 * means, so each stage adds the means of its components; unattributed time counts as Other.
 */
export function scorecardStageLatency(
	scorecard: StrategyScorecard,
): StageLatency[] {
	const totals = new Map<LatencyGroup, number>();
	for (const [component, summary] of Object.entries(
		scorecard.stage_latency ?? {},
	)) {
		const group = COMPONENT_GROUPS[component] ?? "other";
		totals.set(group, (totals.get(group) ?? 0) + summary.mean);
	}
	return LATENCY_GROUPS.map(({ id, label }) => ({
		group: id,
		label,
		milliseconds: totals.get(id) ?? 0,
	})).filter((stage) => stage.milliseconds > 0);
}

export const totalMilliseconds = (stages: readonly StageLatency[]) =>
	stages.reduce((total, stage) => total + stage.milliseconds, 0);

/** Milliseconds under one second, seconds above, as the chart prints them in its bars. */
export const formatStageTime = (milliseconds: number) =>
	milliseconds < MILLISECONDS_PER_SECOND
		? formatMs(milliseconds)
		: formatSeconds(milliseconds);
