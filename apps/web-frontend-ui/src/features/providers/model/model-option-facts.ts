import { formatBytes } from "@/shared/lib/format";
import type {
	LocalModelHardware,
	ModelBenchmark,
	ProviderModelOption,
} from "./provider-types";

export const MISSING_FACT = "—";
export const MEMORY_ESTIMATE_ASSUMPTION =
	"Memory is an estimate: fp32 weights at batch 32 × 512 tokens, plus the runtime. Longer inputs need more.";

const BYTES_PER_MEGABYTE = 1_000_000;
const PRICE_SIGNIFICANT_DIGITS = 3;
const BENCHMARK_DECIMAL_PLACES = 1;
const SOURCE_ATTRIBUTIONS: Partial<Record<ModelBenchmark["name"], string>> = {
	artificial_analysis_intelligence:
		"AA = Artificial Analysis (artificialanalysis.ai)",
	agentset_elo: "ELO = Agentset reranker ranking",
	ettin_rerank: "nDCG = Ettin reranker study",
};

const BENCHMARK_SHORT_LABELS: Record<ModelBenchmark["name"], string> = {
	mteb_retrieval: "MTEB",
	ettin_rerank: "nDCG",
	agentset_elo: "ELO",
	jevbench: "JevBench",
	artificial_analysis_intelligence: "AA index",
};

export const ACCELERATOR_LABELS: Record<
	LocalModelHardware["accelerator"],
	string
> = {
	cpu_ok: "CPU is fine",
	gpu_recommended: "GPU recommended for large corpora",
};

const usdFormat = new Intl.NumberFormat("en-US", {
	style: "currency",
	currency: "USD",
	maximumSignificantDigits: PRICE_SIGNIFICANT_DIGITS,
});

const formatBenchmarkValue = (benchmark: ModelBenchmark) =>
	benchmark.name === "agentset_elo"
		? Math.round(benchmark.value).toString()
		: benchmark.value.toFixed(BENCHMARK_DECIMAL_PLACES);

export function formatBenchmark(
	benchmark: ModelBenchmark | null | undefined,
): string {
	if (!benchmark) return MISSING_FACT;
	return `${BENCHMARK_SHORT_LABELS[benchmark.name]} ${formatBenchmarkValue(benchmark)}`;
}

export function describeBenchmarkSource(benchmark: ModelBenchmark): string {
	const version = benchmark.benchmark_version
		? ` ${benchmark.benchmark_version}`
		: "";
	return `${benchmark.label}${version} · ${benchmark.source_label}, retrieved ${benchmark.retrieved_on}`;
}

export function formatModelPrice(option: ProviderModelOption): string {
	if (option.cost_per_thousand_queries != null)
		return `${usdFormat.format(option.cost_per_thousand_queries)}/1K queries`;
	const inputCost = option.input_cost_per_million_tokens;
	const outputCost = option.output_cost_per_million_tokens;
	if (inputCost == null) return MISSING_FACT;
	const isFree = inputCost === 0 && !outputCost;
	if (isFree) return "Free";
	return outputCost
		? `${usdFormat.format(inputCost)} / ${usdFormat.format(outputCost)} per M`
		: `${usdFormat.format(inputCost)}/M tokens`;
}

export function formatHardware(
	hardware: LocalModelHardware | null | undefined,
): string {
	if (!hardware) return MISSING_FACT;
	return `~${formatBytes(hardware.estimated_memory_megabytes * BYTES_PER_MEGABYTE)} RAM`;
}

export function modelOptionFacts(option: ProviderModelOption): {
	benchmark: string;
	cost: string;
} {
	return {
		benchmark: formatBenchmark(option.benchmark),
		cost:
			option.source === "local"
				? formatHardware(option.hardware)
				: formatModelPrice(option),
	};
}

export interface BenchmarkSource {
	label: string;
	rankingUrl: string;
}

const sourceAttribution = (benchmark: ModelBenchmark) =>
	SOURCE_ATTRIBUTIONS[benchmark.name] ?? benchmark.source_label;

export function benchmarkSourcesOf(
	options: readonly ProviderModelOption[],
): BenchmarkSource[] {
	const sourcesByLabel = new Map<string, BenchmarkSource>();
	for (const { benchmark } of options) {
		if (!benchmark) continue;
		const label = sourceAttribution(benchmark);
		if (!sourcesByLabel.has(label))
			sourcesByLabel.set(label, { label, rankingUrl: benchmark.source_url });
	}
	return [...sourcesByLabel.values()];
}

export const sourcesHeading = (sources: readonly BenchmarkSource[]) =>
	sources.length === 1 ? "Source" : "Sources";
