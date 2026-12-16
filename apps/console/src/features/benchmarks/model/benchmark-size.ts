import { formatBytes, formatInt } from "@/shared/lib/format";
import type { Benchmark } from "./benchmark-types";

const compactFormat = new Intl.NumberFormat("en", {
	notation: "compact",
	maximumFractionDigits: 1,
});

export interface BenchmarkSize {
	documents: string;
	questions: string;
	download: string;
	tokensToEmbed: string;
}

/** The size of a benchmark before its install; the tokens are an estimate, because the chunking decides them. */
export function describeBenchmarkSize(
	benchmark: Pick<
		Benchmark,
		"document_count" | "case_count" | "download_bytes" | "approximate_tokens"
	>,
): BenchmarkSize {
	return {
		documents: formatInt(benchmark.document_count),
		questions: formatInt(benchmark.case_count),
		download: formatBytes(benchmark.download_bytes),
		tokensToEmbed: `~${compactFormat.format(benchmark.approximate_tokens)}`,
	};
}
