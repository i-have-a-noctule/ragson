import { expect, test } from "vitest";
import type { Benchmark } from "@/features/benchmarks";
import {
	countOfOriginRows,
	knowledgeBaseRows,
	offeredBenchmarks,
} from "./knowledge-base-rows";
import type { StagedKnowledgeBase } from "./knowledge-base-stages";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";

const knowledgeBaseOf = (
	id: string,
	origin: KnowledgeBaseInfo["origin"],
): StagedKnowledgeBase => ({
	knowledgeBase: {
		id,
		name: null,
		description: null,
		origin,
		ingested: true,
		documents: 4,
		chunks: 12,
		embedding_model: null,
		last_ingested_at: null,
		last_ingestion_error: null,
		source_files: [],
		text_language: "english",
		preloaded: false,
	},
	indexes: [],
	state: "ready",
});

const benchmarkOf = (
	benchmarkId: Benchmark["benchmark_id"],
	installed: boolean,
): Benchmark => ({
	benchmark_id: benchmarkId,
	knowledge_base_id: `benchmark_${benchmarkId}`,
	title: benchmarkId,
	description: "",
	license: "",
	attribution: "",
	source_url: "",
	documentation_url: "https://arxiv.org/abs/2409.12941",
	repository_id: "",
	revision: "",
	document_count: 1,
	case_count: 1,
	approximate_tokens: 1,
	download_bytes: 1,
	installed,
	install: null,
});

const staged = [
	knowledgeBaseOf("handbook", "uploaded"),
	knowledgeBaseOf("benchmark_multihop_rag", "benchmark"),
];
const offers = offeredBenchmarks(
	[benchmarkOf("multihop_rag", true), benchmarkOf("frames", false)],
	staged.map((item) => item.knowledgeBase.id),
);
const idsOf = (filters: Parameters<typeof knowledgeBaseRows>[2]) =>
	knowledgeBaseRows(staged, offers, filters).map((row) => row.id);

test("an installed benchmark is a knowledge base row, a missing one an offer row", () => {
	expect(offers.map((benchmark) => benchmark.benchmark_id)).toEqual(["frames"]);
	expect(idsOf({ status: undefined, origin: undefined })).toEqual([
		"handbook",
		"benchmark_multihop_rag",
		"benchmark_frames",
	]);
});

test("the filters keep offers only where they belong", () => {
	expect(idsOf({ status: undefined, origin: "benchmarks" })).toEqual([
		"benchmark_multihop_rag",
		"benchmark_frames",
	]);
	expect(idsOf({ status: undefined, origin: "yours" })).toEqual(["handbook"]);
	expect(idsOf({ status: "ready", origin: undefined })).toEqual([
		"handbook",
		"benchmark_multihop_rag",
	]);
	expect(countOfOriginRows(staged, offers, "benchmarks")).toBe(2);
});
