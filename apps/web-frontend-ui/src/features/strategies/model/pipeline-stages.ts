import type {
	ParameterSpec,
	StrategyName,
	StrategyParameterCatalog,
} from "./strategy-types";

export type StageKind = "retrieval" | "fusion" | "scoring" | "model";

// "per-turn" repeats once per agent turn; "at-turn-cap" runs only when the agent reaches its cap.
export type ModelCallRole = "once" | "per-turn" | "at-turn-cap";

export interface ModelCallSpec {
	role: ModelCallRole;
	does: string;
}

export interface PipelineStage {
	id: string;
	label: string;
	kind: StageKind;
	modelCall?: ModelCallSpec;
	parameterNames: readonly string[];
}

export const STAGE_KIND_LABELS: Record<StageKind, string> = {
	retrieval: "Retrieval",
	fusion: "Fusion",
	scoring: "Scoring",
	model: "Model call",
};

const ANSWER: PipelineStage = {
	id: "answer",
	label: "Answer",
	kind: "model",
	modelCall: {
		role: "once",
		does: "Writes the answer from the top passages and cites them.",
	},
	parameterNames: ["top_k"],
};

const FUSION: PipelineStage = {
	id: "fusion",
	label: "Rank fusion",
	kind: "fusion",
	parameterNames: ["rank_fusion_smoothing_constant"],
};

const BM25: PipelineStage = {
	id: "bm25",
	label: "BM25",
	kind: "retrieval",
	parameterNames: [
		"bm25_term_frequency_saturation",
		"bm25_length_normalization",
	],
};

const VECTOR: PipelineStage = {
	id: "vector",
	label: "Vector search",
	kind: "retrieval",
	parameterNames: [],
};

// Stages in one column run side by side. Mirrors the steps each backend strategy runs
// (rag_sdk/strategies/rag_strategies); parameter names are the backend's. A parameter the map does
// not know still shows in its own group, so a new backend setting is never hidden.
export const STRATEGY_PIPELINES: Record<StrategyName, PipelineStage[][]> = {
	simple: [[VECTOR], [ANSWER]],
	hybrid_bm25: [
		[
			{ ...VECTOR, parameterNames: ["retriever_candidate_count"] },
			{
				...BM25,
				parameterNames: ["retriever_candidate_count", ...BM25.parameterNames],
			},
		],
		[FUSION],
		[ANSWER],
	],
	hybrid_bm25_rerank: [
		[VECTOR, BM25],
		[FUSION],
		[
			{
				id: "rerank",
				label: "LLM rerank",
				kind: "scoring",
				modelCall: {
					role: "once",
					does: "Reads the fused candidates together and reorders them.",
				},
				parameterNames: ["rerank_candidate_count"],
			},
		],
		[ANSWER],
	],
	evidence_judge: [
		[VECTOR, BM25],
		[FUSION],
		[
			{
				id: "judge",
				label: "Evidence judge",
				kind: "scoring",
				modelCall: {
					role: "once",
					does: "Judges each candidate for relevance, trust tier, status and staleness.",
				},
				parameterNames: ["judge_candidate_count", "drop_irrelevant_passages"],
			},
		],
		[ANSWER],
	],
	knowledge_graph: [
		[
			{
				id: "seeds",
				label: "Vector seeds",
				kind: "retrieval",
				parameterNames: ["seed_chunk_count"],
			},
		],
		[
			{
				id: "graph",
				label: "Graph expand",
				kind: "scoring",
				parameterNames: ["max_hops", "neighbor_score_decay"],
			},
		],
		[ANSWER],
	],
	multi_query: [
		[
			{
				id: "variants",
				label: "Question variants",
				kind: "model",
				modelCall: {
					role: "once",
					does: "Rewrites the question several ways before any search runs.",
				},
				parameterNames: ["variant_count", "include_original_query"],
			},
		],
		[
			{
				id: "vector",
				label: "Vector × n",
				kind: "retrieval",
				parameterNames: ["retriever_candidate_count"],
			},
		],
		[FUSION],
		[ANSWER],
	],
	agentic: [
		[
			{
				id: "agent",
				label: "Agent turn",
				kind: "model",
				modelCall: {
					role: "per-turn",
					does: "Reads the evidence so far and calls a tool, or answers.",
				},
				parameterNames: ["max_iterations"],
			},
		],
		[
			{
				id: "tools",
				label: "Search, read, follow links",
				kind: "retrieval",
				parameterNames: ["search_result_count", "max_tool_result_characters"],
			},
		],
		[
			{
				id: "answer",
				label: "Forced answer",
				kind: "model",
				modelCall: {
					role: "at-turn-cap",
					does: "Only when the turn cap is reached: answers with the evidence gathered.",
				},
				parameterNames: [],
			},
		],
	],
};

export const pipelineStagesOf = (strategy: StrategyName) =>
	STRATEGY_PIPELINES[strategy].flat();

// Each column lists the settings of its stages once, in catalog order.
export function columnParameters(
	catalog: StrategyParameterCatalog,
): ParameterSpec[][] {
	return STRATEGY_PIPELINES[catalog.strategy].map((column) => {
		const names = new Set(column.flatMap((stage) => stage.parameterNames));
		return catalog.parameters.filter((spec) => names.has(spec.name));
	});
}

export function unstagedParameters(
	catalog: StrategyParameterCatalog,
): ParameterSpec[] {
	const staged = new Set(
		pipelineStagesOf(catalog.strategy).flatMap((stage) => stage.parameterNames),
	);
	return catalog.parameters.filter((spec) => !staged.has(spec.name));
}

export const pipelineSummaryOf = (strategy: StrategyName) =>
	STRATEGY_PIPELINES[strategy]
		.map((column) => column.map((stage) => stage.label).join(" and "))
		.join(", then ");

// The first three architectures get wider panels so the grid fills two rows: 3 × 4 then 4 × 3.
const WIDE_PANEL_COUNT = 3;

export const architecturePanelSpan = (index: number): 4 | 3 =>
	index < WIDE_PANEL_COUNT ? 4 : 3;
