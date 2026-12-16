import { describe, expect, it } from "vitest";
import type { IndexInfo } from "@/features/knowledge-bases";
import type {
	ParameterSpec,
	StrategyParameterCatalog,
} from "@/features/strategies";
import { contenderReadout } from "./contender-readout";
import { contenderSetupGroups } from "./contender-setup";
import type { Contender } from "./experiment-types";

const integerSpec = (name: string, title: string): ParameterSpec => ({
	name,
	title,
	type: "integer",
	default: 0,
	description: "",
	options: [],
	recommended_range: "",
	sources: [],
});

const catalog: StrategyParameterCatalog = {
	strategy: "simple",
	label: "Simple",
	short_label: "Simple",
	description: "",
	pipeline: [
		[
			{
				id: "vector",
				label: "Vector",
				kind: "retrieval",
				parameter_names: ["top_k", "retriever_candidate_count"],
			},
		],
		[
			{
				id: "answer",
				label: "Answer",
				kind: "model",
				model_call: { does: "", role: "once" },
				parameter_names: [],
			},
		],
	],
	parameters: [
		integerSpec("top_k", "Top k"),
		integerSpec("retriever_candidate_count", "Candidates"),
	],
	available: true,
	unavailable_reason: null,
};

const contender = (contenderId: string, topK: number): Contender => ({
	contender_id: contenderId,
	name: contenderId,
	strategy: "simple",
	index_id: "default",
	// The fixture fills only the architecture these tests use.
	parameters: {
		simple: { top_k: topK, retriever_candidate_count: 20 },
	} as unknown as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	providers_used: [
		{
			role: "llm",
			connection_id: "c",
			provider_type: "openrouter",
			model: "glm-5.3-flash",
			via_fallback: false,
		},
		{
			role: "embedding",
			connection_id: "c",
			provider_type: "openrouter",
			model: "embed-fast",
			via_fallback: false,
		},
	],
});

const defaultIndex: IndexInfo = {
	index_id: "default",
	embedding_model: "embed-fast",
	knowledge_base_id: "kb",
	chunks: 120,
	is_default: true,
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	options: { quantization: "none" },
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status: "ready",
	chunker: "whole_doc",
	chunking: null,
};

const baseline = contender("baseline", 5);
const wider = contender("wider", 8);
const contenders = [baseline, wider];
const groups = contenderSetupGroups({
	contenders,
	baselineContenderId: "baseline",
	enrichmentCatalog: [],
	indexes: [defaultIndex],
	directory: new Map([["simple", catalog]]),
});

const settingsOf = (contenderPosition: number, columnPosition: number) =>
	contenderReadout(
		contenders[contenderPosition] ?? baseline,
		catalog,
		groups,
		contenderPosition,
	)[columnPosition]?.settings ?? [];

describe("contenderReadout", () => {
	it("follows the stage order of the pipeline", () => {
		const columns = contenderReadout(baseline, catalog, groups, 0);

		expect(columns.map((column) => column.key)).toEqual(["vector", "answer"]);
	});

	it("puts the index and every parameter, advanced ones included, under retrieval", () => {
		expect(settingsOf(0, 0).map((setting) => setting.label)).toEqual([
			"Index",
			"Embedding model",
			"Vector store",
			"Scope",
			"Chunking",
			"Document parser",
			"Vector size",
			"Vector format",
			"Chunks",
			"Top k",
			"Candidates",
		]);
	});

	it("puts the language model and the answer approach under the answer", () => {
		expect(
			settingsOf(0, 1).map((setting) => [setting.label, setting.text]),
		).toEqual([
			["Language model", "glm-5.3-flash"],
			["Answer approach", "Direct"],
		]);
	});

	it("marks only the values that differ from the baseline", () => {
		const changed = settingsOf(1, 0).filter((setting) => setting.isChanged);

		expect(changed.map((setting) => [setting.label, setting.text])).toEqual([
			["Top k", "8"],
		]);
		expect(settingsOf(0, 0).some((setting) => setting.isChanged)).toBe(false);
	});
});
