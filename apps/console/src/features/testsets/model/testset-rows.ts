import type { Benchmark } from "@/features/benchmarks";
import type { TestsetFilters } from "./testset-filters";
import type { TestsetSummary } from "./testset-types";

/** One row of the Test sets table: a test set on this server, or the test set of an official benchmark it can install. */
export type TestsetRow =
	| { kind: "testset"; id: string; testset: TestsetSummary }
	| { kind: "benchmark_offer"; id: string; benchmark: Benchmark };

/** The benchmarks whose test set is not in the list on screen; the install gives that test set the id of its knowledge base. */
export const offeredBenchmarkTestsets = (
	benchmarks: readonly Benchmark[] | undefined,
	testsetIds: readonly string[],
): Benchmark[] =>
	(benchmarks ?? []).filter(
		(benchmark) => !testsetIds.includes(benchmark.knowledge_base_id),
	);

/** An offer has no status and no knowledge base here yet, so those filters hide it; the benchmark source keeps it. */
export function testsetRows(
	shownTestsets: readonly TestsetSummary[],
	offers: readonly Benchmark[],
	{ source, knowledgeBaseId, status }: TestsetFilters,
): TestsetRow[] {
	const showsOffers =
		status === undefined &&
		knowledgeBaseId === undefined &&
		(source === undefined || source === "benchmark");
	return [
		...shownTestsets.map(
			(testset): TestsetRow => ({
				kind: "testset",
				id: testset.testset_id,
				testset,
			}),
		),
		...(showsOffers
			? offers.map(
					(benchmark): TestsetRow => ({
						kind: "benchmark_offer",
						id: benchmark.knowledge_base_id,
						benchmark,
					}),
				)
			: []),
	];
}
