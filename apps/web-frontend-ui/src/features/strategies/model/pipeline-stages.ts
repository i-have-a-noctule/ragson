import type {
	ParameterSpec,
	StrategyName,
	StrategyParameterCatalog,
} from "./strategy-types";

export interface PipelineStage {
	id: string;
	label: string;
	parameterNames: readonly string[];
}

// Stages in one column run side by side. Mirrors the steps each backend strategy runs
// (rag_sdk/strategies/rag_strategies); parameter names are the backend's. A parameter the map does
// not know still shows under every stage filter, so a new backend setting is never hidden.
export const STRATEGY_PIPELINES: Record<StrategyName, PipelineStage[][]> = {
	simple: [
		[{ id: "vector", label: "vector", parameterNames: [] }],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	hybrid_bm25: [
		[
			{
				id: "vector",
				label: "vector",
				parameterNames: ["retriever_candidate_count"],
			},
			{
				id: "bm25",
				label: "bm25",
				parameterNames: [
					"retriever_candidate_count",
					"bm25_term_frequency_saturation",
					"bm25_length_normalization",
				],
			},
		],
		[
			{
				id: "fusion",
				label: "rrf",
				parameterNames: ["rank_fusion_smoothing_constant"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	hybrid_bm25_rerank: [
		[
			{ id: "vector", label: "vector", parameterNames: [] },
			{
				id: "bm25",
				label: "bm25",
				parameterNames: [
					"bm25_term_frequency_saturation",
					"bm25_length_normalization",
				],
			},
		],
		[
			{
				id: "fusion",
				label: "rrf",
				parameterNames: ["rank_fusion_smoothing_constant"],
			},
		],
		[
			{
				id: "rerank",
				label: "llm rerank",
				parameterNames: ["rerank_candidate_count"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	evidence_judge: [
		[
			{ id: "vector", label: "vector", parameterNames: [] },
			{
				id: "bm25",
				label: "bm25",
				parameterNames: [
					"bm25_term_frequency_saturation",
					"bm25_length_normalization",
				],
			},
		],
		[
			{
				id: "fusion",
				label: "rrf",
				parameterNames: ["rank_fusion_smoothing_constant"],
			},
		],
		[
			{
				id: "judge",
				label: "evidence judge",
				parameterNames: ["judge_candidate_count", "drop_irrelevant_passages"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	knowledge_graph: [
		[
			{
				id: "seeds",
				label: "vector seeds",
				parameterNames: ["seed_chunk_count"],
			},
		],
		[
			{
				id: "graph",
				label: "graph expand",
				parameterNames: ["max_hops", "neighbor_score_decay"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	multi_query: [
		[
			{
				id: "variants",
				label: "llm variants",
				parameterNames: ["variant_count", "include_original_query"],
			},
		],
		[
			{
				id: "vector",
				label: "vector × n",
				parameterNames: ["retriever_candidate_count"],
			},
		],
		[
			{
				id: "fusion",
				label: "rrf",
				parameterNames: ["rank_fusion_smoothing_constant"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: ["top_k"] }],
	],
	agentic: [
		[{ id: "agent", label: "agent loop", parameterNames: ["max_iterations"] }],
		[
			{
				id: "tools",
				label: "search, read, follow links",
				parameterNames: ["search_result_count", "max_tool_result_characters"],
			},
		],
		[{ id: "answer", label: "answer", parameterNames: [] }],
	],
};

const pipelineStagesOf = (strategy: StrategyName) =>
	STRATEGY_PIPELINES[strategy].flat();

export function stageParameters(
	catalog: StrategyParameterCatalog,
	stageId: string | null,
): ParameterSpec[] {
	if (stageId === null) return catalog.parameters;
	const stages = pipelineStagesOf(catalog.strategy);
	const stage = stages.find((candidate) => candidate.id === stageId);
	if (!stage) return catalog.parameters;
	const stagedNames = new Set(stages.flatMap((each) => each.parameterNames));
	return catalog.parameters.filter(
		(spec) =>
			stage.parameterNames.includes(spec.name) || !stagedNames.has(spec.name),
	);
}

export const settingCountOf = (
	catalog: StrategyParameterCatalog,
	stage: PipelineStage,
) =>
	catalog.parameters.filter((spec) => stage.parameterNames.includes(spec.name))
		.length;

export const stageLabelsOf = (
	strategy: StrategyName,
	parameterName: string,
): string[] =>
	pipelineStagesOf(strategy)
		.filter((stage) => stage.parameterNames.includes(parameterName))
		.map((stage) => stage.label);
