import { describe, expect, test } from "vitest";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";
import { attentionReasons, knowledgeBaseState } from "./pipeline-stages";

const knowledgeBase = (
	overrides: Partial<KnowledgeBaseInfo> = {},
): KnowledgeBaseInfo => ({
	id: "product-docs",
	name: null,
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 14,
	chunks: 120,
	embedding_model: "text-embedding-3-small",
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
	preloaded: false,
	...overrides,
});

const index = (overrides: Partial<IndexInfo> = {}): IndexInfo => ({
	index_id: "default",
	knowledge_base_id: "product-docs",
	is_default: true,
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	options: { quantization: "none" },
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status: "ready",
	chunks: 120,
	chunker: "recursive",
	embedding_model: "text-embedding-3-small",
	...overrides,
});

describe("knowledgeBaseState", () => {
	test("a building index wins over a failed one", () => {
		const indexes = [
			index(),
			index({ index_id: "a", is_default: false, status: "failed" }),
			index({ index_id: "b", is_default: false, status: "building" }),
		];
		expect(knowledgeBaseState(knowledgeBase(), indexes)).toBe("building");
	});

	test("a failed index or ingestion error needs attention", () => {
		const failed = [
			index({ index_id: "a", is_default: false, status: "failed" }),
		];
		expect(knowledgeBaseState(knowledgeBase(), failed)).toBe("needs_attention");
		expect(
			knowledgeBaseState(knowledgeBase({ last_ingestion_error: "401" }), [
				index(),
			]),
		).toBe("needs_attention");
	});

	test("nothing ingested and no index means not indexed", () => {
		expect(knowledgeBaseState(knowledgeBase({ ingested: false }), [])).toBe(
			"not_indexed",
		);
		expect(knowledgeBaseState(knowledgeBase(), [index()])).toBe("ready");
	});
});

describe("the default index", () => {
	const named = index({ index_id: "recursive-500-200", is_default: false });

	test("ready indexes without a default need attention, and say why", () => {
		const indexes = [named];

		expect(knowledgeBaseState(knowledgeBase(), indexes)).toBe(
			"needs_attention",
		);
		expect(
			attentionReasons(knowledgeBase(), indexes).map((reason) => reason.key),
		).toEqual(["default-index"]);
	});

	test("a default index in another store with another model is ready", () => {
		const elsewhere = index({
			embedding_model: "BAAI/bge-small-en-v1.5",
			uses_current_embedding_model: false,
			vector_store_connection_id: "env:lancedb",
			vector_store_name: "LanceDB",
			options: { quantization: "none" },
			vector_store_type: "lancedb",
			in_default_vector_store: false,
		});

		expect(knowledgeBaseState(knowledgeBase(), [named, elsewhere])).toBe(
			"ready",
		);
		expect(attentionReasons(knowledgeBase(), [named, elsewhere])).toEqual([]);
	});
});

describe("attentionReasons", () => {
	test("is empty for a healthy knowledge base", () => {
		expect(attentionReasons(knowledgeBase(), [index()])).toEqual([]);
	});

	test("explains a failed ingestion and points at the sources stage", () => {
		const [reason] = attentionReasons(
			knowledgeBase({
				ingested: false,
				last_ingestion_error: "401 from the provider",
			}),
			[],
		);
		expect(reason.stage).toBe("sources");
		expect(reason.summary).toBe("Ingestion failed. Nothing to search yet.");
		expect(reason.detail).toBe("401 from the provider");
		expect(reason.isKeyRejected).toBe(false);
	});

	test("keeps older chunks searchable when a later ingestion fails", () => {
		const [reason] = attentionReasons(
			knowledgeBase({ last_ingestion_error: "timeout" }),
			[index()],
		);
		expect(reason.summary).toBe(
			"The last ingestion failed. Questions still search the previous chunks.",
		);
	});

	test("names a rejected API key so the fix points at Models", () => {
		const [ingestion, failedIndex] = attentionReasons(
			knowledgeBase({
				ingested: false,
				last_ingestion_error:
					"embedding request authentication failed: API key expired.",
			}),
			[
				index({
					index_id: "a",
					status: "failed",
					error: "Invalid API key provided",
				}),
			],
		);
		expect(ingestion.isKeyRejected).toBe(true);
		expect(ingestion.summary).toBe(
			"The API key was rejected. Nothing to search yet.",
		);
		expect(failedIndex.isKeyRejected).toBe(true);
		expect(failedIndex.summary).toBe(
			"Index a failed: the API key was rejected.",
		);
	});

	test("lists every failed index with its error or a fallback", () => {
		const reasons = attentionReasons(knowledgeBase(), [
			index(),
			index({
				index_id: "a",
				is_default: false,
				uses_current_embedding_model: true,
				status: "failed",
				error: "disk full",
			}),
			index({ index_id: "b", is_default: false, status: "failed" }),
		]);
		expect(
			reasons.map((reason) => [reason.key, reason.stage, reason.detail]),
		).toEqual([
			["index:a", "vectors", "disk full"],
			["index:b", "vectors", "The server did not report a reason."],
		]);
	});
});
