import { describe, expect, test } from "vitest";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";
import {
	attentionReasons,
	knowledgeBaseState,
	pipelineStages,
} from "./pipeline-stages";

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
	...overrides,
});

const index = (overrides: Partial<IndexInfo> = {}): IndexInfo => ({
	index_id: "default",
	knowledge_base_id: "product-docs",
	is_default: true,
	status: "ready",
	chunks: 120,
	chunker: "recursive",
	embedding_model: "text-embedding-3-small",
	...overrides,
});

const stage = (stages: ReturnType<typeof pipelineStages>, id: string) =>
	stages.find((candidate) => candidate.id === id);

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

describe("pipelineStages", () => {
	test("returns the four stages in pipeline order", () => {
		expect(
			pipelineStages(knowledgeBase(), [index()]).map((each) => each.id),
		).toEqual(["sources", "okf", "chunks", "vectors"]);
	});

	test("describes the default index in the chunk and vector stages", () => {
		const stages = pipelineStages(knowledgeBase(), [
			index({ chunks: 3810, embedding_model: "bge-m3" }),
			index({ index_id: "semantic", is_default: false, chunker: "semantic" }),
		]);
		expect(stage(stages, "chunks")).toMatchObject({
			value: "Recursive split",
			detail: "3,810 chunks in the default index",
			signal: "live",
		});
		expect(stage(stages, "vectors")).toMatchObject({
			value: "bge-m3",
			detail: "2 indexes",
			signal: "live",
		});
	});

	test("marks chunks and vectors idle before the first index", () => {
		const stages = pipelineStages(
			knowledgeBase({ ingested: false, embedding_model: null }),
			[],
		);
		expect(stage(stages, "chunks")).toMatchObject({
			value: "Not chosen",
			signal: "idle",
		});
		expect(stage(stages, "vectors")).toMatchObject({
			value: "Not built",
			detail: "No index yet",
			signal: "idle",
		});
	});

	test("reports a running build before a failed one on the vector stage", () => {
		const stages = pipelineStages(knowledgeBase(), [
			index(),
			index({ index_id: "broken", is_default: false, status: "failed" }),
			index({ index_id: "next", is_default: false, status: "building" }),
		]);
		expect(stage(stages, "vectors")).toMatchObject({
			detail: "Building next",
			signal: "building",
		});
	});

	test("flags the sources stage when the last ingestion failed", () => {
		const stages = pipelineStages(
			knowledgeBase({ last_ingestion_error: "Provider rejected the key" }),
			[index()],
		);
		expect(stage(stages, "sources")?.signal).toBe("failed");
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
