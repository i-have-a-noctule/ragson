import { expect, test } from "vitest";

import type {
	ParameterSpec,
	PipelineStage,
	StrategyParameterCatalog,
} from "@/features/strategies";
import { contenderColumns } from "./contender-pipeline";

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
	parameterNames: string[] = [],
	modelCall: PipelineStage["model_call"] = null,
): PipelineStage => ({
	id,
	label: id,
	kind,
	model_call: modelCall,
	parameter_names: parameterNames,
});

const catalogOf = (
	strategy: StrategyParameterCatalog["strategy"],
	names: string[],
	pipeline: PipelineStage[][],
): StrategyParameterCatalog => ({
	strategy,
	parameters: names.map(spec),
	available: true,
	unavailable_reason: null,
	label: strategy,
	short_label: strategy,
	description: "",
	pipeline,
});

const shape = (columns: ReturnType<typeof contenderColumns>) =>
	columns.map((column) => ({
		stages: column.stages.map((each) => each.id),
		parameters: column.parameters.map((parameter) => parameter.name),
		settings: column.settings,
	}));

test("settings sit under the stage they tune", () => {
	const catalog = catalogOf(
		"hybrid_bm25",
		[
			"top_k",
			"retriever_candidate_count",
			"rank_fusion_smoothing_constant",
			"added_by_backend",
		],
		[
			[
				stage("vector", "retrieval", ["retriever_candidate_count"]),
				stage("bm25", "retrieval", ["retriever_candidate_count"]),
			],
			[stage("fusion", "fusion", ["rank_fusion_smoothing_constant"])],
			[
				stage("answer", "model", ["top_k"], {
					role: "once",
					does: "Answers.",
				}),
			],
		],
	);
	expect(shape(contenderColumns(catalog))).toEqual([
		{
			stages: ["vector", "bm25"],
			parameters: ["retriever_candidate_count"],
			settings: ["index"],
		},
		{
			stages: ["fusion"],
			parameters: ["rank_fusion_smoothing_constant"],
			settings: [],
		},
		{
			stages: ["answer"],
			parameters: ["top_k", "added_by_backend"],
			settings: ["languageModel", "answerApproach"],
		},
	]);
});

test("the agent's model sits under its turn, the index under its tools", () => {
	const catalog = catalogOf(
		"agentic",
		["max_iterations"],
		[
			[
				stage("agent", "model", ["max_iterations"], {
					role: "per_turn",
					does: "Calls a tool.",
				}),
			],
			[stage("tools", "retrieval")],
			[
				stage("answer", "model", [], {
					role: "at_turn_cap",
					does: "Answers at the cap.",
				}),
			],
		],
	);
	expect(
		shape(contenderColumns(catalog)).map((column) => column.settings),
	).toEqual([["languageModel", "answerApproach"], ["index"], []]);
});

test("an architecture with query techniques opens with the Query column", () => {
	const catalog = {
		...catalogOf("simple", ["top_k"], [[stage("vector", "retrieval")]]),
		enrichment_techniques: ["routing" as const, "rewriting" as const],
	};

	expect(shape(contenderColumns(catalog))[0]).toEqual({
		stages: ["query_enrichment"],
		parameters: [],
		settings: ["queryEnrichment"],
	});
	expect(contenderColumns(catalog)).toHaveLength(2);
});

test("the enrichment temperature sits under Query, or is dropped without query techniques", () => {
	const names = ["top_k", "enrichment_temperature"];
	const pipeline = [[stage("vector", "retrieval", ["top_k"])]];
	const withTechniques = {
		...catalogOf("agentic", names, pipeline),
		enrichment_techniques: ["rewriting" as const],
	};
	const withoutTechniques = catalogOf("simple", names, pipeline);

	expect(shape(contenderColumns(withTechniques))).toEqual([
		{
			stages: ["query_enrichment"],
			parameters: ["enrichment_temperature"],
			settings: ["queryEnrichment"],
		},
		{
			stages: ["vector"],
			parameters: ["top_k"],
			settings: ["index", "languageModel", "answerApproach"],
		},
	]);
	expect(shape(contenderColumns(withoutTechniques))).toEqual([
		{
			stages: ["vector"],
			parameters: ["top_k"],
			settings: ["index", "languageModel", "answerApproach"],
		},
	]);
});
