import { expect, test } from "vitest";

import {
	benchmarkSourcesOf,
	describeBenchmarkSource,
	formatBenchmark,
	formatHardware,
	formatModelPrice,
	MISSING_FACT,
	modelOptionFacts,
} from "./model-option-facts";
import type { ModelBenchmark, ProviderModelOption } from "./provider-types";

const benchmarkOf = (
	name: ModelBenchmark["name"],
	value: number,
	sourceLabel = "MTEB",
): ModelBenchmark => ({
	name,
	label: `${name} label`,
	value,
	source_label: sourceLabel,
	source_url: "https://example.org",
	retrieved_on: "2026-10-23",
});

const option = (
	overrides: Partial<ProviderModelOption> = {},
): ProviderModelOption => ({
	model: "m",
	capability: "embedding",
	source: "catalog",
	...overrides,
});

test("each benchmark has its short label", () => {
	expect(formatBenchmark(benchmarkOf("mteb_retrieval", 64.65))).toBe(
		"MTEB 64.7",
	);
	expect(formatBenchmark(benchmarkOf("ettin_rerank", 55.26))).toBe("nDCG 55.3");
	expect(formatBenchmark(benchmarkOf("jevbench", 71.49))).toBe("JevBench 71.5");
	expect(
		formatBenchmark(benchmarkOf("artificial_analysis_intelligence", 57.6)),
	).toBe("AA index 57.6");
	expect(formatBenchmark(null)).toBe(MISSING_FACT);
});

test("ELO is shown as a whole number", () => {
	expect(formatBenchmark(benchmarkOf("agentset_elo", 1544))).toBe("ELO 1544");
});

test("the benchmark source names the version and the retrieval date", () => {
	expect(
		describeBenchmarkSource({
			...benchmarkOf("jevbench", 71.49, "JevBench (Benchmark Heaven)"),
			benchmark_version: "v1.6.1",
		}),
	).toBe(
		"jevbench label v1.6.1 · JevBench (Benchmark Heaven), retrieved 2026-10-23",
	);
});

test("a per-query price wins over per-token prices", () => {
	expect(
		formatModelPrice(
			option({
				cost_per_thousand_queries: 2,
				input_cost_per_million_tokens: 0.05,
			}),
		),
	).toBe("$2/1K queries");
});

test("per-token prices show input and output per million tokens", () => {
	expect(
		formatModelPrice(
			option({
				input_cost_per_million_tokens: 4,
				output_cost_per_million_tokens: 20,
			}),
		),
	).toBe("$4 / $20 per M");
	expect(
		formatModelPrice(option({ input_cost_per_million_tokens: 0.02 })),
	).toBe("$0.02/M tokens");
});

test("a zero input price with no output price is free, an unknown one is missing", () => {
	expect(formatModelPrice(option({ input_cost_per_million_tokens: 0 }))).toBe(
		"Free",
	);
	expect(formatModelPrice(option())).toBe(MISSING_FACT);
});

test("local options show estimated memory instead of a price", () => {
	const hardware = {
		parameter_count: 568_000_000,
		estimated_memory_megabytes: 3800,
		accelerator: "gpu_recommended" as const,
		is_estimated: true,
	};
	expect(formatHardware(hardware)).toBe("~3.8 GB RAM");
	expect(
		modelOptionFacts(
			option({
				source: "local",
				hardware,
				benchmark: benchmarkOf("mteb_retrieval", 54.59),
			}),
		),
	).toEqual({ benchmark: "MTEB 54.6", cost: "~3.8 GB RAM" });
});

test("Artificial Analysis scores carry their required attribution", () => {
	const options = [
		option({ benchmark: benchmarkOf("mteb_retrieval", 60) }),
		option({
			benchmark: benchmarkOf(
				"artificial_analysis_intelligence",
				57.6,
				"Artificial Analysis via OpenRouter",
			),
		}),
		option({ benchmark: benchmarkOf("mteb_retrieval", 50) }),
		option(),
	];
	expect(benchmarkSourcesOf(options)).toEqual([
		{ label: "MTEB", rankingUrl: "https://example.org" },
		{
			label: "AA = Artificial Analysis (artificialanalysis.ai)",
			rankingUrl: "https://example.org",
		},
	]);
	expect(benchmarkSourcesOf([option()])).toEqual([]);
});
