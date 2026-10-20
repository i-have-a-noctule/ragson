import { formatDetailValue, formatInt, formatScore } from "@/shared/lib/format";
import { ANSWER_SYSTEM_PROMPT, buildAnswerPrompt } from "./answer-prompt";
import { CITATION_PATTERN } from "./answer-text";
import type {
	CandidateRow,
	FlowNode,
	FlowStage,
	RAGResult,
	RetrievedChunk,
	RunFocus,
	RunView,
	ScoreSignal,
	SignalStage,
	StrategyName,
	TraceStep,
} from "./playground-types";
import { playgroundRuns } from "./strategy-runs";
import { detailChunks } from "./trace-details";
import {
	AGENT_DONE_STEP,
	AGENT_TOOL_STEP,
	ANSWER_SYNTHESIS_STEP,
	BM25_RETRIEVAL_STEP,
	EVIDENCE_JUDGE_STEP,
	GRAPH_EXPAND_STEP,
	GRAPH_RANK_STEP,
	GRAPH_SEED_STEP,
	LLM_RERANK_STEP,
	QUERY_VARIANTS_STEP,
	RANK_FUSION_STEP,
	VECTOR_RETRIEVAL_STEP,
} from "./trace-steps";

const PERCENT = 100;
const LLM_SCORE_SCALE = 10;
const COSINE_DECIMAL_PLACES = 3;
const BM25_DECIMAL_PLACES = 2;
const RRF_DECIMAL_PLACES = 4;
const LLM_SCORE_DECIMAL_PLACES = 1;

const FALLBACK_SIGNAL_KEY = "returned-passages";

export interface ToolCallStep {
	key: string;
	step: TraceStep;
}

const traceStepKey = (stepIndex: number) => `trace-step-${stepIndex}`;

export const EARLIER_CALL_NOTES: Partial<Record<StrategyName, string>> = {
	hybrid_bm25_rerank:
		"Before this call, an LLM reranker scored the candidates. Its scores are in the Candidates table; its prompt is not returned by the API.",
	evidence_judge:
		"Before this call, the evidence judge scored the candidates. Its verdicts are in the Candidates table; its prompt is not returned by the API.",
	multi_query:
		"Before this call, the LLM wrote the question variants shown in the pipeline. That call is not returned by the API.",
};

export const FUNNEL_EXPLANATIONS: Partial<Record<StrategyName, string>> = {
	simple:
		"One vector search. Its top results go to the model as they are, in similarity order.",
	hybrid_bm25:
		"Vector and BM25 search run side by side. Rank fusion scores each passage as the sum of 1 / (k + rank) over the lists it appears in, so a passage both searches like rises to the top.",
	hybrid_bm25_rerank:
		"Hybrid search builds a wider candidate pool. An LLM then scores every candidate from 0 to 10 and only the best go to the model.",
	evidence_judge:
		"Hybrid search builds a wider candidate pool. The judge scores every candidate on relevance, trust tier, status and staleness, and only the best go to the model.",
	knowledge_graph:
		"Vector search picks seed concepts, then the graph pulls in linked concepts. A neighbor n hops from a seed scores the best seed score × decayⁿ.",
	multi_query:
		"The original question and each variant run their own vector search. Rank fusion merges the lists, so passages several phrasings agree on rise to the top.",
};

export const detailNumber = (
	step: TraceStep,
	key: string,
): number | undefined => {
	const detailValue = step.detail?.[key];
	return typeof detailValue === "number" ? detailValue : undefined;
};

export const detailText = (
	step: TraceStep,
	key: string,
): string | undefined => {
	const detailValue = step.detail?.[key];
	return typeof detailValue === "string" ? detailValue : undefined;
};

const countText = (count: number | undefined, noun: string) =>
	count === undefined ? "" : `${formatInt(count)} ${noun}`;

const narrowing = (from: number | undefined, to: number | undefined) =>
	from === undefined || to === undefined
		? countText(to, "kept")
		: `${formatInt(from)} → ${formatInt(to)}`;

export function splitStepName(stepName: string): [string, string | undefined] {
	const separatorIndex = stepName.indexOf(":");
	return separatorIndex === -1
		? [stepName, undefined]
		: [stepName.slice(0, separatorIndex), stepName.slice(separatorIndex + 1)];
}

function variantLabels(result: RAGResult): Map<string, string> {
	const labels = new Map<string, string>();
	let variantNumber = 0;
	for (const step of result.trace) {
		if (!step.step.startsWith(`${VECTOR_RETRIEVAL_STEP}:`)) continue;
		const isOriginalQuestion = detailText(step, "query") === result.query;
		if (!isOriginalQuestion) variantNumber += 1;
		labels.set(
			step.step,
			isOriginalQuestion ? "Original question" : `Variant ${variantNumber}`,
		);
	}
	return labels;
}

function summarizeToolArguments(step: TraceStep): string {
	const toolArguments = step.detail?.arguments;
	if (typeof toolArguments !== "object" || toolArguments === null) return "";
	return Object.values(toolArguments).map(formatDetailValue).join(", ");
}

function describeStep(
	step: TraceStep,
	labelsByStep: Map<string, string>,
): Omit<FlowNode, "key" | "step" | "sharePercent"> {
	const [name, suffix] = splitStepName(step.step);
	switch (name) {
		case VECTOR_RETRIEVAL_STEP:
			return suffix === undefined
				? {
						label: "Vector search",
						kind: "retrieve",
						count: countText(detailNumber(step, "retrieved"), "found"),
						note: "cosine similarity",
					}
				: {
						label: labelsByStep.get(step.step) ?? step.step,
						kind: "retrieve",
						count: countText(detailNumber(step, "retrieved"), "found"),
						note: detailText(step, "query") ?? "",
					};
		case BM25_RETRIEVAL_STEP:
			return {
				label: "BM25 keyword search",
				kind: "retrieve",
				count: countText(detailNumber(step, "retrieved"), "found"),
				note: "term frequency",
			};
		case RANK_FUSION_STEP: {
			const lists = detailNumber(step, "lists");
			const smoothing = detailNumber(step, "smoothing_constant");
			const listNote = lists ? `${lists} lists, ` : "";
			return {
				label: "Rank fusion (RRF)",
				kind: "fuse",
				count: countText(detailNumber(step, "fused"), "kept"),
				note: smoothing === undefined ? "" : `${listNote}k = ${smoothing}`,
			};
		}
		case LLM_RERANK_STEP:
			return {
				label: "LLM rerank",
				kind: "llm",
				count: narrowing(
					detailNumber(step, "candidates"),
					detailNumber(step, "kept"),
				),
				note: "scores 0 to 10",
			};
		case EVIDENCE_JUDGE_STEP:
			return {
				label: "Evidence judge",
				kind: "llm",
				count: narrowing(
					detailNumber(step, "candidates"),
					detailNumber(step, "selected"),
				),
				note: detailText(step, "model") ?? "",
			};
		case QUERY_VARIANTS_STEP:
			return {
				label: "Question variants",
				kind: "llm",
				count: countText(detailNumber(step, "generated"), "written"),
				note: "",
			};
		case GRAPH_SEED_STEP: {
			const seeds = step.detail?.concepts;
			return {
				label: "Seed concepts",
				kind: "graph",
				count: Array.isArray(seeds) ? countText(seeds.length, "seeds") : "",
				note: "from vector search",
			};
		}
		case GRAPH_EXPAND_STEP: {
			const maxHops = detailNumber(step, "max_hops");
			const decay = detailNumber(step, "neighbor_score_decay");
			const hopsNote =
				maxHops === undefined
					? ""
					: `up to ${maxHops} hop${maxHops === 1 ? "" : "s"}`;
			const decayNote = decay === undefined ? "" : `, decay ${decay}`;
			return {
				label: "Graph expansion",
				kind: "graph",
				count: `${countText(detailNumber(step, "nodes"), "nodes")}, ${countText(detailNumber(step, "edges"), "edges")}`,
				note: `${hopsNote}${decayNote}`,
			};
		}
		case GRAPH_RANK_STEP:
			return {
				label: "Rank by hop decay",
				kind: "graph",
				count: narrowing(
					detailNumber(step, "candidates"),
					detailNumber(step, "selected"),
				),
				note: "",
			};
		case ANSWER_SYNTHESIS_STEP:
			return {
				label: "Answer",
				kind: "answer",
				count: countText(detailNumber(step, "passages"), "in context"),
				note: "one LLM call",
			};
		case AGENT_TOOL_STEP:
			return {
				label: suffix ?? "tool",
				kind: "tool",
				count: "",
				note: summarizeToolArguments(step),
			};
		case AGENT_DONE_STEP: {
			const stoppedAtCap = detailText(step, "stop_reason") === "iteration_cap";
			return {
				label: stoppedAtCap ? "Iteration cap, forced answer" : "Agent answered",
				kind: "answer",
				count: countText(detailNumber(step, "touched"), "touched"),
				note: "",
			};
		}
		default:
			return { label: step.step, kind: "fuse", count: "", note: "" };
	}
}

export function buildFlow(result: RAGResult): FlowStage[] {
	const totalMs = result.trace.reduce(
		(runningTotal, step) => runningTotal + step.latency_ms,
		0,
	);
	const stages: FlowStage[] = [];
	const labelsByStep = variantLabels(result);
	for (const [stepIndex, step] of result.trace.entries()) {
		const node: FlowNode = {
			key: traceStepKey(stepIndex),
			step,
			...describeStep(step, labelsByStep),
			sharePercent: totalMs > 0 ? (step.latency_ms / totalMs) * PERCENT : 0,
		};
		const previousStage = stages.at(-1);
		// Retrievals recorded back to back ran over the same question set: draw them side by side.
		const joinsParallelRetrieval =
			node.kind === "retrieve" && previousStage?.nodes[0].kind === "retrieve";
		if (joinsParallelRetrieval && previousStage) {
			previousStage.nodes.push(node);
			previousStage.latencyMs += step.latency_ms;
			previousStage.sharePercent += node.sharePercent;
			continue;
		}
		stages.push({
			key: node.key,
			nodes: [node],
			latencyMs: step.latency_ms,
			sharePercent: node.sharePercent,
		});
	}
	return stages;
}

interface SignalSpec {
	stageLabel: string;
	label: string;
	listKeys: string[];
	formatScore: (chunk: RetrievedChunk) => string;
	scoreOf: (chunk: RetrievedChunk) => number;
}

const plainScore = (decimalPlaces: number) => ({
	formatScore: (chunk: RetrievedChunk) =>
		formatScore(chunk.score, decimalPlaces),
	scoreOf: (chunk: RetrievedChunk) => chunk.score,
});

const llmScore = {
	formatScore: (chunk: RetrievedChunk) =>
		`${formatScore(chunk.score * LLM_SCORE_SCALE, LLM_SCORE_DECIMAL_PLACES)}/10`,
	scoreOf: (chunk: RetrievedChunk) => chunk.score,
};

function signalSpecFor(
	step: TraceStep,
	labelsByStep: Map<string, string>,
): SignalSpec | null {
	const [name, suffix] = splitStepName(step.step);
	switch (name) {
		case VECTOR_RETRIEVAL_STEP:
			return {
				stageLabel: "Retrieval",
				label:
					suffix === undefined
						? "Vector"
						: (labelsByStep.get(step.step) ?? step.step),
				listKeys: ["chunks"],
				...plainScore(COSINE_DECIMAL_PLACES),
			};
		case BM25_RETRIEVAL_STEP:
			return {
				stageLabel: "Retrieval",
				label: "BM25",
				listKeys: ["chunks"],
				...plainScore(BM25_DECIMAL_PLACES),
			};
		case RANK_FUSION_STEP:
			return {
				stageLabel: "Fusion",
				label: "RRF score",
				listKeys: ["chunks"],
				...plainScore(RRF_DECIMAL_PLACES),
			};
		case LLM_RERANK_STEP:
			return {
				stageLabel: "Rerank",
				label: "LLM score",
				listKeys: ["scored_candidates", "chunks"],
				...llmScore,
			};
		case EVIDENCE_JUDGE_STEP:
			return {
				stageLabel: "Judge",
				label: "Judge score",
				listKeys: ["scored_candidates", "chunks"],
				...llmScore,
			};
		case GRAPH_RANK_STEP:
			return {
				stageLabel: "Graph",
				label: "Graph score",
				listKeys: ["chunks"],
				...plainScore(COSINE_DECIMAL_PLACES),
			};
		default:
			return null;
	}
}

function toSignal(
	key: string,
	spec: SignalSpec,
	chunks: RetrievedChunk[],
	stageIndex: number,
): ScoreSignal {
	return {
		key,
		label: spec.label,
		stageIndex,
		formatScore: spec.formatScore,
		maximum: Math.max(0, ...chunks.map(spec.scoreOf)),
		scoreOf: spec.scoreOf,
		entries: new Map(
			chunks.map((chunk, index) => [
				chunk.chunk_id,
				{ rank: index + 1, chunk },
			]),
		),
	};
}

export function buildSignalStages(result: RAGResult): SignalStage[] {
	const stages: SignalStage[] = [];
	const labelsByStep = variantLabels(result);
	for (const [stepIndex, step] of result.trace.entries()) {
		const signalKey = traceStepKey(stepIndex);
		const spec = signalSpecFor(step, labelsByStep);
		if (!spec) continue;
		const chunks = spec.listKeys
			.map((key) => detailChunks(step, key))
			.find(Boolean);
		if (!chunks) continue;
		const currentStage = stages.at(-1);
		if (currentStage?.label === spec.stageLabel) {
			currentStage.signals.push(
				toSignal(signalKey, spec, chunks, stages.length - 1),
			);
			continue;
		}
		stages.push({
			key: signalKey,
			label: spec.stageLabel,
			signals: [toSignal(signalKey, spec, chunks, stages.length)],
		});
	}
	if (stages.length > 0) return stages;
	// Simple search (or an older backend): the passages sent to the model are the only ranked list.
	const fallbackSpec = {
		label: result.strategy === "simple" ? "Vector" : "Score",
		...plainScore(COSINE_DECIMAL_PLACES),
	};
	return [
		{
			key: FALLBACK_SIGNAL_KEY,
			label: "Retrieval",
			signals: [
				toSignal(
					FALLBACK_SIGNAL_KEY,
					{ ...fallbackSpec, stageLabel: "Retrieval", listKeys: [] },
					result.chunks,
					0,
				),
			],
		},
	];
}

function lastStageContaining(chunkId: string, stages: SignalStage[]): number {
	for (let stageIndex = stages.length - 1; stageIndex >= 0; stageIndex -= 1) {
		if (
			stages[stageIndex].signals.some((signal) => signal.entries.has(chunkId))
		)
			return stageIndex;
	}
	return -1;
}

function bestRankInStage(chunkId: string, stage: SignalStage): number {
	const ranks = stage.signals.flatMap(
		(signal) => signal.entries.get(chunkId)?.rank ?? [],
	);
	return Math.min(Number.POSITIVE_INFINITY, ...ranks);
}

export function buildCandidateRows(
	result: RAGResult,
	stages: SignalStage[],
): CandidateRow[] {
	const contextRankById = new Map(
		result.chunks.map((chunk, index) => [chunk.chunk_id, index + 1]),
	);
	const chunkById = new Map<string, RetrievedChunk>();
	for (const stage of stages) {
		for (const signal of stage.signals) {
			for (const { chunk } of signal.entries.values())
				chunkById.set(chunk.chunk_id, chunk);
		}
	}
	// The returned passages carry full text and final metadata, so they win over trace copies.
	for (const chunk of result.chunks) chunkById.set(chunk.chunk_id, chunk);

	const rows = [...chunkById.values()].map((chunk): CandidateRow => {
		const lastStageIndex = lastStageContaining(chunk.chunk_id, stages);
		const isLastStage = lastStageIndex === stages.length - 1;
		const cutStage = isLastStage
			? stages[lastStageIndex]
			: stages[lastStageIndex + 1];
		return {
			chunk,
			contextRank: contextRankById.get(chunk.chunk_id) ?? null,
			lastStageIndex,
			bestRankInLastStage:
				lastStageIndex >= 0
					? bestRankInStage(chunk.chunk_id, stages[lastStageIndex])
					: Number.POSITIVE_INFINITY,
			cutAt: cutStage?.label ?? "Retrieval",
		};
	});
	return rows.sort(
		(first, second) =>
			(first.contextRank ?? Number.POSITIVE_INFINITY) -
				(second.contextRank ?? Number.POSITIVE_INFINITY) ||
			second.lastStageIndex - first.lastStageIndex ||
			first.bestRankInLastStage - second.bestRankInLastStage ||
			first.chunk.concept_path.localeCompare(second.chunk.concept_path),
	);
}

// The backend caps each traced list (MAXIMUM_CHUNK_PAYLOAD_ITEMS), so a pool can be larger than its list.
export function truncationNote(result: RAGResult): string {
	for (const step of result.trace) {
		const total = detailNumber(step, "candidates");
		const listed = (
			detailChunks(step, "scored_candidates") ?? detailChunks(step, "chunks")
		)?.length;
		const isTruncated =
			total !== undefined &&
			listed !== undefined &&
			listed > 0 &&
			listed < total;
		if (isTruncated) {
			return ` The trace lists the top ${formatInt(listed)} of ${formatInt(total)} candidates at ${describeStep(step, variantLabels(result)).label.toLowerCase()}.`;
		}
	}
	return "";
}

export function citedPaths(answer: string): string[] {
	return [
		...new Set(
			[...answer.matchAll(CITATION_PATTERN)].map((citation) => citation[1]),
		),
	];
}

export const toolCallsOf = (result: RAGResult): ToolCallStep[] =>
	[...result.trace.entries()]
		.filter(([, step]) => step.step.startsWith(`${AGENT_TOOL_STEP}:`))
		.map(([stepIndex, step]) => ({ key: traceStepKey(stepIndex), step }));

export function defaultFocus(view: RunView): RunFocus {
	const firstFinished = playgroundRuns(view).find((run) => run.result);
	const firstRun = firstFinished ?? playgroundRuns(view)[0];
	return { strategy: firstRun.strategy, indexId: firstRun.index_id };
}

export function contextForClipboard(result: RAGResult): string {
	return `SYSTEM:\n${ANSWER_SYSTEM_PROMPT}\n\nUSER:\n${buildAnswerPrompt(result.query, result.chunks)}`;
}
