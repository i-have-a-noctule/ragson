import type { Benchmark } from "./benchmark-types";

/** The benchmark a knowledge base or a test set came from: both carry the id of its knowledge base. */
export const benchmarkOfRecord = (
	benchmarks: readonly Benchmark[] | undefined,
	recordId: string,
): Benchmark | undefined =>
	benchmarks?.find((benchmark) => benchmark.knowledge_base_id === recordId);
