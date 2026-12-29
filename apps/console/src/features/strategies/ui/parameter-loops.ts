import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import type { ParameterSpec } from "../model/strategy-types";

type ParameterLoop = Omit<ConceptLoop, "name">;

const passages = () => import("./parameter-loop-scenes");
const fusion = () => import("./fusion-loop-scenes");
const modelCalls = () => import("./model-loop-scenes");
const graph = () => import("./graph-loop-scenes");

const CANDIDATES: ParameterLoop = {
	question:
		"How many passages does the search look at before it picks the best ones?",
	loadScene: () => passages().then((scenes) => scenes.candidatesLoop),
};
const LIST_DEPTH: ParameterLoop = {
	...CANDIDATES,
	question: "How deep does this one list go before the two lists merge?",
};
const TEMPERATURE: ParameterLoop = {
	question: "How freely does the model pick the next word?",
	loadScene: () => modelCalls().then((scenes) => scenes.temperatureLoop),
};
const FUSION_WEIGHT: ParameterLoop = {
	question: "How much does this search count when the two lists merge?",
	loadScene: () => fusion().then((scenes) => scenes.fusionWeightLoop),
};
const COLUMN_WEIGHT: ParameterLoop = {
	question: "How much does a keyword count when it is found in this place?",
	loadScene: () => fusion().then((scenes) => scenes.columnWeightLoop),
};

/** The loops by parameter name. A parameter that its label explains has none. */
const PARAMETER_LOOPS = new Map<string, ParameterLoop>([
	[
		"top_k",
		{
			question: "How many of the found passages does the model read?",
			loadScene: () => passages().then((scenes) => scenes.topKLoop),
		},
	],
	["retriever_candidate_count", CANDIDATES],
	[
		"rerank_candidate_count",
		{
			...CANDIDATES,
			question:
				"How many passages does the reranker read before it orders them?",
		},
	],
	[
		"judge_candidate_count",
		{
			...CANDIDATES,
			question: "How many passages does the evidence judge read in one call?",
		},
	],
	["vector_candidate_count", LIST_DEPTH],
	["lexical_candidate_count", LIST_DEPTH],
	[
		"minimum_passage_score",
		{
			question: "How good must a passage be to reach the model at all?",
			loadScene: () => passages().then((scenes) => scenes.minimumScoreLoop),
		},
	],
	[
		"passage_diversity",
		{
			question: "Should a passage that repeats another one lose its place?",
			loadScene: () => passages().then((scenes) => scenes.diversityLoop),
		},
	],
	[
		"rescore_quantized",
		{
			question:
				"Can a second look with full vectors repair what small vectors lose?",
			loadScene: () => passages().then((scenes) => scenes.rescoreLoop),
		},
	],
	[
		"context_delivery",
		{
			question: "Does the model get the passages, or does it search for them?",
			loadScene: () => passages().then((scenes) => scenes.contextDeliveryLoop),
		},
	],
	[
		"max_searches",
		{
			question: "How many times may the model search before it must answer?",
			loadScene: () => modelCalls().then((scenes) => scenes.turnCapLoop),
		},
	],
	[
		"max_iterations",
		{
			question: "How many turns does the agent get before it must answer?",
			loadScene: () => modelCalls().then((scenes) => scenes.turnCapLoop),
		},
	],
	[
		"search_result_count",
		{
			question: "How many passages does one search give to the agent?",
			loadScene: () => modelCalls().then((scenes) => scenes.searchResultsLoop),
		},
	],
	[
		"answer_generator",
		{
			question: "Does the model name its evidence before it writes?",
			loadScene: () => modelCalls().then((scenes) => scenes.answerStyleLoop),
		},
	],
	["answer_temperature", TEMPERATURE],
	["enrichment_temperature", TEMPERATURE],
	["judge_temperature", TEMPERATURE],
	["agent_turn_temperature", TEMPERATURE],
	[
		"rank_fusion",
		{
			question: "How do two ranked lists become one?",
			loadScene: () => fusion().then((scenes) => scenes.rankFusionLoop),
		},
	],
	[
		"rank_fusion_smoothing_constant",
		{
			question: "How much more does the first place count than the fifth?",
			loadScene: () => fusion().then((scenes) => scenes.fusionConstantLoop),
		},
	],
	["semantic_fusion_weight", FUSION_WEIGHT],
	["lexical_fusion_weight", FUSION_WEIGHT],
	["lexical_text_weight", COLUMN_WEIGHT],
	["lexical_heading_weight", COLUMN_WEIGHT],
	["lexical_title_weight", COLUMN_WEIGHT],
	[
		"reranker",
		{
			question: "Which model reads the candidates again and orders them?",
			loadScene: () => fusion().then((scenes) => scenes.rerankLoop),
		},
	],
	[
		"drop_irrelevant_passages",
		{
			question: "May fewer passages reach the model when some do not help?",
			loadScene: () => fusion().then((scenes) => scenes.dropIrrelevantLoop),
		},
	],
	[
		"seed_chunk_count",
		{
			question: "How many found passages start the walk through the links?",
			loadScene: () => graph().then((scenes) => scenes.graphHopsLoop),
		},
	],
	[
		"max_hops",
		{
			question: "How many links away from a found passage may the walk go?",
			loadScene: () => graph().then((scenes) => scenes.graphHopsLoop),
		},
	],
	[
		"neighbor_score_decay",
		{
			question: "How much of its score does a passage lose with each hop?",
			loadScene: () => graph().then((scenes) => scenes.hopDecayLoop),
		},
	],
	[
		"linked_fact_count",
		{
			question: "How many facts near the question start the walk?",
			loadScene: () => graph().then((scenes) => scenes.linkedFactsLoop),
		},
	],
	[
		"fact_filter",
		{
			question: "Should a model drop the facts that do not help?",
			loadScene: () => graph().then((scenes) => scenes.factFilterLoop),
		},
	],
	[
		"damping",
		{
			question: "How far from the facts of the question does the walk go?",
			loadScene: () => graph().then((scenes) => scenes.dampingLoop),
		},
	],
	[
		"passage_seed_weight",
		{
			question: "Do found passages start the walk too, beside the facts?",
			loadScene: () => graph().then((scenes) => scenes.passageSeedLoop),
		},
	],
]);

export const LOOPED_PARAMETER_NAMES: readonly string[] = [
	...PARAMETER_LOOPS.keys(),
];

/** The loop of one strategy parameter, named as the catalog names it. */
export function parameterLoopOf(
	spec: Pick<ParameterSpec, "name" | "title">,
): ConceptLoop | undefined {
	const loop = PARAMETER_LOOPS.get(spec.name);
	return loop && { ...loop, name: spec.title };
}
