import { expect, test } from "vitest";
import type { Benchmark } from "@/features/benchmarks";
import { offeredBenchmarkTestsets, testsetRows } from "./testset-rows";
import type { TestsetSummary } from "./testset-types";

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

const handbook: TestsetSummary = {
	testset_id: "handbook",
	name: "Handbook",
	description: "",
	source: "user",
	case_count: 3,
	knowledge_base_ids: ["handbook"],
	created_at: "2026-12-14T00:00:00Z",
	updated_at: "2026-12-14T00:00:00Z",
};

test("a benchmark without its test set is an offer row, after the test sets", () => {
	const offers = offeredBenchmarkTestsets(
		[benchmarkOf("multihop_rag", true), benchmarkOf("frames", false)],
		["handbook", "benchmark_multihop_rag"],
	);
	const rows = testsetRows([handbook], offers, {
		source: undefined,
		knowledgeBaseId: undefined,
	});

	expect(rows.map((row) => `${row.kind}:${row.id}`)).toEqual([
		"testset:handbook",
		"benchmark_offer:benchmark_frames",
	]);
});

test("a status, a knowledge base or another source hides the offers", () => {
	const offers = [benchmarkOf("frames", false)];
	const offerCount = (filters: Parameters<typeof testsetRows>[2]) =>
		testsetRows([], offers, filters).length;

	expect(offerCount({ source: "benchmark", knowledgeBaseId: undefined })).toBe(
		1,
	);
	expect(offerCount({ source: "user", knowledgeBaseId: undefined })).toBe(0);
	expect(offerCount({ source: undefined, knowledgeBaseId: "handbook" })).toBe(
		0,
	);
	expect(
		offerCount({
			source: undefined,
			knowledgeBaseId: undefined,
			status: "ready",
		}),
	).toBe(0);
});
