import { describe, expect, it } from "vitest";
import type { IndexInfo } from "@/features/knowledge-bases";
import type {
	EnrichmentTechniqueCatalog,
	ParameterSpec,
	StrategyParameterCatalog,
} from "@/features/strategies";
import {
	changedCountsOf,
	contenderSetupGroups,
	MODEL_DEFAULT,
	NOT_RECORDED,
	NOT_USED,
	type SetupGroup,
} from "./contender-setup";
import type { Contender } from "./experiment-types";

const SIMPLE_PARAMETERS = {
	top_k: 5,
	answer_generator: "single_prompt",
	minimum_passage_score: 0,
} as const;

const HYBRID_PARAMETERS = {
	...SIMPLE_PARAMETERS,
	rank_fusion: "reciprocal_rank_fusion",
	rank_fusion_smoothing_constant: 60,
	semantic_fusion_weight: 1,
	lexical_fusion_weight: 1,
	lexical_text_weight: 1,
	lexical_heading_weight: 1,
	lexical_title_weight: 1,
	retriever_candidate_count: 20,
} as const;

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

const catalog = (
	strategy: "simple" | "hybrid_bm25",
	label: string,
	parameters: ParameterSpec[],
): StrategyParameterCatalog => ({
	strategy,
	label,
	short_label: label,
	description: "",
	pipeline: [
		[{ id: "vector", label: "Vector", kind: "retrieval", parameter_names: [] }],
	],
	parameters,
	available: true,
	unavailable_reason: null,
});

const directory = new Map([
	[
		"simple" as const,
		catalog("simple", "Simple", [integerSpec("top_k", "Top k")]),
	],
	[
		"hybrid_bm25" as const,
		catalog("hybrid_bm25", "Hybrid BM25", [
			integerSpec("top_k", "Top k"),
			integerSpec("retriever_candidate_count", "Candidates"),
		]),
	],
]);

const enrichmentCatalog: EnrichmentTechniqueCatalog[] = [
	{
		technique: "decomposition",
		label: "Decompose",
		description: "",
		available: true,
		model_role: "enrichment_llm",
		parameters: [integerSpec("maximum_sub_questions", "Sub-questions")],
	},
];

const contender = (
	overrides: Partial<Contender> & Pick<Contender, "contender_id">,
): Contender => ({
	name: overrides.contender_id,
	strategy: "simple",
	index_id: "default",
	// The fixture fills only the architectures these tests use.
	parameters: {
		simple: SIMPLE_PARAMETERS,
		hybrid_bm25: HYBRID_PARAMETERS,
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
	...overrides,
});

const index = (
	indexId: string,
	embeddingModel: string,
	chunks: number,
): IndexInfo => ({
	index_id: indexId,
	embedding_model: embeddingModel,
	knowledge_base_id: "kb",
	chunks,
	is_default: indexId === "default",
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	options: { quantization: "none" },
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status: "ready",
	chunker: "whole_doc",
	chunking: null,
});

const baseline = contender({ contender_id: "baseline" });
const proContender = contender({
	contender_id: "pro",
	index_id: "sentence",
	provider_selections: {
		embedding: { connection_id: "c", model: "embed-pro" },
	},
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
			model: "embed-pro",
			via_fallback: false,
		},
	],
});
const hybrid = contender({
	contender_id: "hybrid",
	strategy: "hybrid_bm25",
	query_enrichment: { decomposition: { maximum_sub_questions: 3 } },
	providers_used: [
		...(baseline.providers_used ?? []),
		{
			role: "enrichment_llm",
			connection_id: "c",
			provider_type: "openrouter",
			model: "glm-5.3-flash",
			via_fallback: true,
		},
	],
});

const groupsFor = (contenders: Contender[]) =>
	contenderSetupGroups({
		contenders,
		baselineContenderId: "baseline",
		enrichmentCatalog,
		indexes: [
			index("default", "embed-fast", 120),
			index("sentence", "embed-pro", 300),
		],
		directory,
	});

const rowOf = (groups: SetupGroup[], groupId: string, rowId: string) =>
	groups
		.find((group) => group.id === groupId)
		?.rows.find((row) => row.id === rowId);

describe("contenderSetupGroups", () => {
	it("marks the settings that differ from the baseline", () => {
		const groups = groupsFor([baseline, proContender]);
		expect(rowOf(groups, "architecture", "strategy")?.cells).toEqual([
			{ text: "Simple", tone: "same" },
			{ text: "Simple", tone: "same" },
		]);
		expect(rowOf(groups, "index", "embedding-model")?.cells).toEqual([
			{ text: "embed-fast", tone: "same" },
			{ text: "embed-pro", tone: "changed" },
		]);
		expect(
			rowOf(groups, "index", "chunks")?.cells.map((cell) => cell.text),
		).toEqual(["120", "300"]);
	});

	it("finds each index with the embedding model the contender searched with", () => {
		const groups = groupsFor([
			baseline,
			contender({ contender_id: "gone", index_id: "sentence" }),
		]);
		expect(rowOf(groups, "index", "chunking")?.cells[1].text).toBe(
			"No longer in the knowledge base",
		);
	});

	it("shows the vector store of each index, and finds the index in that store", () => {
		const chroma = {
			kind: "vector_store" as const,
			connection_id: "builtin:chroma",
			store_type: "chroma" as const,
			display_name: "Chroma",
		};
		const pgvector = {
			kind: "vector_store" as const,
			connection_id: "env:pgvector",
			store_type: "pgvector" as const,
			display_name: "pgvector local",
		};
		const groups = contenderSetupGroups({
			contenders: [
				contender({ contender_id: "baseline", vector_store: chroma }),
				contender({
					contender_id: "elsewhere",
					vector_store_connection_id: "env:pgvector",
					vector_store: pgvector,
				}),
			],
			baselineContenderId: "baseline",
			enrichmentCatalog,
			indexes: [
				index("default", "embed-fast", 120),
				{
					...index("default", "embed-fast", 90),
					vector_store_connection_id: "env:pgvector",
					in_default_vector_store: false,
				},
			],
			directory,
		});
		expect(rowOf(groups, "index", "vector-store")?.cells).toEqual([
			{ text: "Chroma", tone: "same" },
			{ text: "pgvector local", tone: "changed" },
		]);
		expect(
			rowOf(groups, "index", "chunks")?.cells.map((cell) => cell.text),
		).toEqual(["120", "90"]);
	});

	it("shows a scoped contender against a baseline that searches the whole index", () => {
		const scoped = {
			...proContender,
			concept_filter: {
				root_folders: ["policies"],
				concept_types: [],
				tags: [],
				statuses: [],
				trust_tiers: [],
				exclude_stale: true,
			},
		};
		const groups = groupsFor([baseline, scoped]);
		expect(rowOf(groups, "index", "scope")?.cells).toEqual([
			{ text: "Whole index", tone: "same" },
			{ text: "Root folders: policies · Fresh only", tone: "changed" },
		]);
	});

	it("shows the routing model only for a contender that routes", () => {
		const routed = contender({
			contender_id: "routed",
			query_enrichment: {
				routing: { maximum_folders: 2, minimum_probability: 0.5 },
			},
			provider_selections: {
				routing_decision: { connection_id: "c", model: "jev-mini" },
			},
		});
		const groups = groupsFor([baseline, routed]);
		expect(rowOf(groups, "models", "routing_decision")?.cells).toEqual([
			{ text: "Not used", tone: "absent" },
			{ text: "jev-mini", tone: "changed" },
		]);
		expect(rowOf(groups, "models", "rerank_decision")).toBeUndefined();
	});

	it("says an experiment saved before stores per index did not record its store", () => {
		const groups = groupsFor([baseline, proContender]);
		expect(rowOf(groups, "index", "vector-store")?.cells).toEqual([
			{ text: NOT_RECORDED, tone: "same" },
			{ text: NOT_RECORDED, tone: "same" },
		]);
	});

	it("shows a parameter as not used by an architecture that has none", () => {
		const groups = groupsFor([baseline, hybrid]);
		expect(
			rowOf(groups, "parameters", "retriever_candidate_count")?.cells,
		).toEqual([
			{ text: NOT_USED, tone: "absent" },
			{ text: "20", tone: "changed" },
		]);
		expect(rowOf(groups, "parameters", "top_k")?.cells[1].tone).toBe("same");
	});

	it("lists the enrichment techniques with their settings, and the model they call", () => {
		const groups = groupsFor([baseline, hybrid]);
		expect(rowOf(groups, "query-enrichment", "decomposition")?.cells).toEqual([
			{ text: "Off", tone: "same" },
			{ text: "On · Sub-questions 3", tone: "changed" },
		]);
		expect(rowOf(groups, "models", "enrichment_llm")?.cells[0].tone).toBe(
			"absent",
		);
		expect(rowOf(groups, "models", "rerank")).toBeUndefined();
	});

	it("says None when no contender enriches the question", () => {
		const groups = groupsFor([baseline, proContender]);
		expect(rowOf(groups, "query-enrichment", "techniques")?.cells[0].text).toBe(
			"None",
		);
	});

	it("counts the changed settings of each contender", () => {
		expect(changedCountsOf(groupsFor([baseline, proContender]))).toEqual([
			0, 3,
		]);
	});
});

describe("index options", () => {
	const shorter: IndexInfo = {
		...index("sentence-5-1-dim-512", "embed-fast", 120),
		options: { quantization: "none", embedding_dimensions: 512 },
	};
	const groupsWith = (other: IndexInfo) =>
		contenderSetupGroups({
			contenders: [
				baseline,
				contender({ contender_id: "other", index_id: other.index_id }),
			],
			baselineContenderId: "baseline",
			enrichmentCatalog,
			indexes: [index("default", "embed-fast", 120), other],
			directory,
		});

	it("counts a contender that differs only in size once", () => {
		const groups = groupsWith(shorter);
		expect(rowOf(groups, "index", "vector-size")?.cells).toEqual([
			{ text: "Full size", tone: "same" },
			{ text: "512", tone: "changed" },
		]);
		expect(changedCountsOf(groups)).toEqual([0, 1]);
	});
});

describe("temperature rows", () => {
	const temperatureSpec: ParameterSpec = {
		...integerSpec("answer_temperature", "Answer temperature"),
		type: "number",
		default: 0.1,
	};
	const temperatureDirectory = new Map([
		[
			"simple" as const,
			catalog("simple", "Simple", [
				integerSpec("top_k", "Top k"),
				temperatureSpec,
			]),
		],
	]);
	// The fixture fills only the architecture this test uses.
	const parameters = {
		simple: { ...SIMPLE_PARAMETERS, answer_temperature: 0.1 },
	} as unknown as Contender["parameters"];

	it("shows the applied value, the model default or that an old run has no record", () => {
		const groups = contenderSetupGroups({
			contenders: [
				contender({
					contender_id: "applied",
					parameters,
					temperatures: { answer_temperature: 0.1 },
				}),
				contender({
					contender_id: "refused",
					parameters,
					temperatures: { answer_temperature: null },
				}),
				contender({ contender_id: "old", parameters }),
			],
			baselineContenderId: "applied",
			enrichmentCatalog: [],
			indexes: [],
			directory: temperatureDirectory,
		});

		const temperatureRow = groups
			.find((group) => group.id === "parameters")
			?.rows.find((row) => row.id === "answer_temperature");
		expect(temperatureRow?.cells.map((cell) => cell.text)).toEqual([
			"0.1",
			MODEL_DEFAULT,
			NOT_RECORDED,
		]);
	});
});

it("starts the prompts group with each answer approach by name", () => {
	const quoteFirst = contender({
		contender_id: "quote",
		answer_approach: {
			source: "built_in",
			approach_id: "quote_first",
			name: "Quote first",
			text: "Before you answer, find the sentences.",
		},
	});

	const approachRow = rowOf(
		groupsFor([baseline, quoteFirst]),
		"prompts",
		"answer_approach",
	);

	expect(approachRow?.cells).toEqual([
		{ text: "Direct", tone: "same" },
		{ text: "Quote first", tone: "changed" },
	]);
});

describe("conditional settings", () => {
	it("read Not used for a contender whose condition hides them", () => {
		const maxSearches: ParameterSpec = {
			...integerSpec("max_searches", "Max searches"),
			shown_when: { parameter: "context_delivery", equals: "search_tool" },
		};
		const withSimpleParameters = (
			contenderId: string,
			simple: Record<string, string | number>,
		) =>
			contender({
				contender_id: contenderId,
				// The fixture fills only the architecture this test uses.
				parameters: { simple } as unknown as Contender["parameters"],
			});
		const groups = contenderSetupGroups({
			contenders: [
				withSimpleParameters("baseline", { max_searches: 3 }),
				withSimpleParameters("tool", {
					max_searches: 3,
					context_delivery: "search_tool",
				}),
			],
			baselineContenderId: "baseline",
			enrichmentCatalog,
			indexes: [],
			directory: new Map([
				["simple" as const, catalog("simple", "Simple", [maxSearches])],
			]),
		});

		expect(
			rowOf(groups, "parameters", "max_searches")?.cells.map(
				(cell) => cell.text,
			),
		).toEqual(["Not used", "3"]);
	});
});
