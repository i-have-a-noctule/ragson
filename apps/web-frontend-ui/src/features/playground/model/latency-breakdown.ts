import type { LatencyComponent, RAGResult } from "./playground-types";

export type LatencyGroup =
	| "embedding"
	| "search"
	| "scoring"
	| "llm_steps"
	| "answer"
	| "other";

export interface LatencyGroupInfo {
	id: LatencyGroup;
	label: string;
}

export interface LatencyComponentInfo {
	id: LatencyComponent;
	label: string;
	group: LatencyGroup;
	description: string;
}

export interface LatencySegment {
	label: string;
	description: string;
	group: LatencyGroup;
	milliseconds: number;
}

// Stack order; the chart colors are validated for colorblind separation in this order.
export const LATENCY_GROUPS: LatencyGroupInfo[] = [
	{ id: "embedding", label: "Embedding" },
	{ id: "search", label: "Database fetch and search" },
	{ id: "scoring", label: "Scoring and ranking" },
	{ id: "llm_steps", label: "LLM steps before the answer" },
	{ id: "answer", label: "Answer generation" },
	{ id: "other", label: "Other" },
];

export const LATENCY_COMPONENTS: LatencyComponentInfo[] = [
	{
		id: "query_embedding",
		label: "Query embedding",
		group: "embedding",
		description: "Turning each search query into a vector.",
	},
	{
		id: "vector_search",
		label: "Vector search",
		group: "search",
		description:
			"One round trip to Chroma that fetches candidates and scores them by similarity in the same call.",
	},
	{
		id: "document_fetch",
		label: "Document fetch",
		group: "search",
		description:
			"Reading passages from the stores: the BM25 corpus, graph neighbors, full concepts.",
	},
	{
		id: "graph_traversal",
		label: "Graph traversal",
		group: "search",
		description: "Walking concept links in Neo4j.",
	},
	{
		id: "lexical_scoring",
		label: "BM25 scoring",
		group: "scoring",
		description: "Scoring every passage against the query terms in the app.",
	},
	{
		id: "candidate_ranking",
		label: "Fusion and ranking",
		group: "scoring",
		description: "Rank fusion and graph score decay in the app.",
	},
	{
		id: "query_rewriting",
		label: "Query rewriting",
		group: "llm_steps",
		description: "The LLM writing question variants.",
	},
	{
		id: "reranking",
		label: "Rerank or judge",
		group: "llm_steps",
		description: "The LLM scoring the candidate pool.",
	},
	{
		id: "agent_reasoning",
		label: "Agent reasoning",
		group: "llm_steps",
		description: "Agent turns that chose the next tool call.",
	},
	{
		id: "answer_generation",
		label: "Answer generation",
		group: "answer",
		description: "The LLM call that wrote the answer.",
	},
];

export const OTHER_DESCRIPTION =
	"Time the backend did not attribute to a stage: orchestration, serialization and tracing.";

export const componentMilliseconds = (
	result: RAGResult,
	component: LatencyComponent,
) => result.latency_breakdown?.[component] ?? 0;

export function attributedMilliseconds(result: RAGResult): number {
	return LATENCY_COMPONENTS.reduce(
		(runningTotal, component) =>
			runningTotal + componentMilliseconds(result, component.id),
		0,
	);
}

export const unattributedMilliseconds = (result: RAGResult) =>
	Math.max(0, result.latency_ms - attributedMilliseconds(result));

export const hasLatencyBreakdown = (result: RAGResult) =>
	Object.keys(result.latency_breakdown ?? {}).length > 0;

export function latencySegments(result: RAGResult): LatencySegment[] {
	const stepSegments = LATENCY_COMPONENTS.filter(
		(component) => component.id in (result.latency_breakdown ?? {}),
	).map((component) => ({
		label: component.label,
		description: component.description,
		group: component.group,
		milliseconds: componentMilliseconds(result, component.id),
	}));
	const otherSegment: LatencySegment = {
		label: "Other",
		description: OTHER_DESCRIPTION,
		group: "other",
		milliseconds: unattributedMilliseconds(result),
	};
	return [...stepSegments, otherSegment];
}
