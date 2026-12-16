import { expect, test } from "vitest";
import type {
	ParameterSpec,
	PipelineStage,
	StrategyParameterCatalog,
} from "@/features/strategies";
import { newContender } from "./contender-draft";
import { contenderLayout, describeStageAdvanced } from "./contender-layout";

const spec = (name: string): ParameterSpec => ({
	name,
	title: name,
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 50,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-8",
	sources: [],
	options: [],
});

const stage = (
	id: string,
	kind: PipelineStage["kind"],
	parameterNames: string[],
): PipelineStage => ({
	id,
	label: id,
	kind,
	model_call: null,
	parameter_names: parameterNames,
});

const CATALOG: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	parameters: ["top_k", "retriever_candidate_count", "added_by_backend"].map(
		spec,
	),
	available: true,
	unavailable_reason: null,
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	enrichment_techniques: ["rewriting", "expansion"],
	pipeline: [
		[stage("vector", "retrieval", ["retriever_candidate_count"])],
		[stage("answer", "model", ["top_k"])],
	],
};
const contender = newContender([], "hybrid_bm25", CATALOG);
const namesOf = (specs: readonly ParameterSpec[]) =>
	specs.map((parameter) => parameter.name);

test("every control has one place, and a parameter the console does not know is advanced", () => {
	const { stages } = contenderLayout(contender, CATALOG);

	expect(
		stages.map((stage) => [
			stage.key,
			namesOf(stage.keyParameters),
			namesOf(stage.advancedParameters),
			stage.settings,
		]),
	).toEqual([
		["query_enrichment", [], [], ["queryEnrichment"]],
		[
			"vector",
			[],
			["retriever_candidate_count"],
			["index", "languageModel", "answerApproach"],
		],
		["answer", ["top_k"], ["added_by_backend"], []],
	]);
});

test("the pipeline counts every advanced setting, and each stage counts its changed ones", () => {
	const changed = {
		...contender,
		parameters: { top_k: 8, retriever_candidate_count: 20 },
	};
	const layout = contenderLayout(changed, CATALOG);

	expect(layout.advancedCount).toBe(2);
	expect(layout.stages.map(describeStageAdvanced)).toEqual([
		"0 advanced",
		"1 advanced, 1 changed",
		"1 advanced",
	]);
});

test("a stage model folds under its stage only while that stage runs", () => {
	const rerankCatalog: StrategyParameterCatalog = {
		...CATALOG,
		strategy: "hybrid_bm25_rerank",
		enrichment_techniques: ["routing"],
		parameters: [
			...CATALOG.parameters,
			{ ...spec("reranker"), type: "choice", default: "model" },
		],
		pipeline: [
			[stage("vector", "retrieval", ["retriever_candidate_count"])],
			[stage("rerank", "scoring", ["reranker"])],
			[stage("answer", "model", ["top_k"])],
		],
	};
	const base = newContender([], "hybrid_bm25_rerank", rerankCatalog);
	const modelsOf = (contender: typeof base) =>
		contenderLayout(contender, rerankCatalog).stages.map(
			(layoutStage) => layoutStage.advancedModels,
		);

	expect(modelsOf(base)).toEqual([[], [], [], []]);
	const routed = {
		...base,
		enrichment: { routing: {} },
		parameters: { reranker: "decision" },
		rerankDecisionModel: { connection_id: "openrouter", model: "jev-mini" },
	};
	expect(modelsOf(routed)).toEqual([
		["routingModel"],
		[],
		["rerankDecisionModel"],
		[],
	]);
	expect(
		describeStageAdvanced(contenderLayout(routed, rerankCatalog).stages[2]),
	).toBe("2 advanced, 2 changed");
});
