import { expect, test } from "vitest";
import {
	countOfOrigin,
	countOfStage,
	filteredByOrigin,
	filteredByStage,
	knowledgeBasesSearchSchema,
	stagedKnowledgeBases,
	stageOf,
} from "./knowledge-base-stages";
import type {
	IndexCatalog,
	IndexInfo,
	KnowledgeBaseInfo,
} from "./knowledge-base-types";

const baseOf = (
	id: string,
	overrides: Partial<KnowledgeBaseInfo> = {},
): KnowledgeBaseInfo => ({
	id,
	name: null,
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 4,
	chunks: 12,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
	preloaded: false,
	...overrides,
});

const indexOf = (
	knowledgeBaseId: string,
	status: IndexInfo["status"],
): IndexInfo => ({
	index_id: "default",
	knowledge_base_id: knowledgeBaseId,
	is_default: true,
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	options: { quantization: "none" },
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status,
	chunks: 12,
	chunker: "fixed_size",
});

const catalogOf = (indexes: IndexInfo[]): IndexCatalog => ({
	knowledgeBaseIds: indexes.map((index) => index.knowledge_base_id),
	indexesByKnowledgeBase: new Map(
		indexes.map((index) => [index.knowledge_base_id, [index]]),
	),
	loadErrorsByKnowledgeBase: new Map(),
});

test("gives each knowledge base the status of its state", () => {
	const staged = stagedKnowledgeBases(
		[
			baseOf("handbook"),
			baseOf("tickets"),
			baseOf("draft", { ingested: false, chunks: 0 }),
			baseOf("broken", { last_ingestion_error: "API key expired." }),
		],
		catalogOf([indexOf("handbook", "ready"), indexOf("tickets", "building")]),
	);

	expect(staged.map(stageOf)).toEqual([
		"ready",
		"in_progress",
		"in_progress",
		"attention",
	]);
	expect(staged.map((item) => item.state)).toEqual([
		"ready",
		"building",
		"not_indexed",
		"needs_attention",
	]);
	expect(staged[0].indexes).toHaveLength(1);
	expect(countOfStage(staged, "in_progress")).toBe(2);
});

test("the status filter keeps one status, or every knowledge base", () => {
	const staged = stagedKnowledgeBases(
		[baseOf("handbook"), baseOf("broken", { last_ingestion_error: "boom" })],
		catalogOf([indexOf("handbook", "ready")]),
	);
	expect(
		filteredByStage(staged, "attention").map((item) => item.knowledgeBase.id),
	).toEqual(["broken"]);
	expect(filteredByStage(staged, undefined)).toHaveLength(2);
});

test("drops an unknown status from the link instead of failing", () => {
	expect(
		knowledgeBasesSearchSchema.parse({
			status: "archived",
			defaultIndex: "handbook",
		}),
	).toEqual({ status: undefined, defaultIndex: "handbook" });
});

test("the origin filter keeps benchmarks apart from your own knowledge bases", () => {
	const staged = stagedKnowledgeBases(
		[
			baseOf("uploaded", { origin: "uploaded" }),
			baseOf("benchmark_frames", { origin: "benchmark" }),
			baseOf("demo", { origin: "built_in" }),
		],
		catalogOf([]),
	);

	const ids = (origin: "benchmarks" | "yours" | undefined) =>
		filteredByOrigin(staged, origin).map((item) => item.knowledgeBase.id);

	expect(ids("benchmarks")).toEqual(["benchmark_frames"]);
	expect(ids("yours")).toEqual(["uploaded"]);
	expect(ids(undefined)).toHaveLength(3);
	expect(countOfOrigin(staged, "benchmarks")).toBe(1);
	expect(knowledgeBasesSearchSchema.parse({ origin: "elsewhere" }).origin).toBe(
		undefined,
	);
});
