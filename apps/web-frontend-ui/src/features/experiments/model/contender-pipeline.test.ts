import { expect, test } from "vitest";

import type {
	ParameterSpec,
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

const catalogOf = (
	strategy: StrategyParameterCatalog["strategy"],
	names: string[],
): StrategyParameterCatalog => ({
	strategy,
	parameters: names.map(spec),
	available: true,
	unavailable_reason: null,
	label: "",
	short_label: "",
	description: "",
	pipeline: [],
});

const shape = (columns: ReturnType<typeof contenderColumns>) =>
	columns.map((column) => ({
		stages: column.stages.map((stage) => stage.id),
		parameters: column.parameters.map((parameter) => parameter.name),
		settings: column.settings,
	}));

test("settings sit under the stage they tune", () => {
	const catalog = catalogOf("hybrid_bm25", [
		"top_k",
		"retriever_candidate_count",
		"rank_fusion_smoothing_constant",
		"added_by_backend",
	]);
	expect(shape(contenderColumns("hybrid_bm25", catalog))).toEqual([
		{
			stages: ["vector", "bm25"],
			parameters: ["retriever_candidate_count"],
			settings: ["index", "embeddingModel"],
		},
		{
			stages: ["fusion"],
			parameters: ["rank_fusion_smoothing_constant"],
			settings: [],
		},
		{
			stages: ["answer"],
			parameters: ["top_k", "added_by_backend"],
			settings: ["languageModel"],
		},
	]);
});

test("the agent's model sits under its turn, the index under its tools", () => {
	const columns = shape(
		contenderColumns("agentic", catalogOf("agentic", ["max_iterations"])),
	);
	expect(columns.map((column) => column.settings)).toEqual([
		["languageModel"],
		["index", "embeddingModel"],
		[],
	]);
});

test("the stages draw before the catalog loads", () => {
	expect(shape(contenderColumns("simple", undefined))).toEqual([
		{
			stages: ["vector"],
			parameters: [],
			settings: ["index", "embeddingModel"],
		},
		{ stages: ["answer"], parameters: [], settings: ["languageModel"] },
	]);
});
